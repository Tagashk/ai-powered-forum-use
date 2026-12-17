import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { configureHttpMiddleware } from "../src/middleware/http-security.js";

const secret = "isolated-security-test-secret";
const token = jwt.sign({ id: 1 }, secret);
const originalAvatarDir = process.env.AVATAR_UPLOAD_DIR;
let avatarDir;
const servers = [];
let developmentUrl;
let productionUrl;

const startApp = async (env) => {
  const app = express();
  configureHttpMiddleware(app, env);
  app.get("/protected", (req, res) => {
    try {
      const match = /^Bearer (.+)$/.exec(req.get("Authorization") || "");
      if (!match) throw new Error("Missing bearer token");
      jwt.verify(match[1], secret);
      res.json({ ok: true });
    } catch {
      res.sendStatus(401);
    }
  });
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
};

before(async () => {
  avatarDir = await mkdtemp(join(tmpdir(), "forum-http-security-"));
  await writeFile(join(avatarDir, "avatar.png"), Buffer.from("avatar fixture"));
  process.env.AVATAR_UPLOAD_DIR = avatarDir;
  developmentUrl = await startApp({ NODE_ENV: "development" });
  productionUrl = await startApp({
    NODE_ENV: "production",
    CLIENT_URL: " https://forum.example, https://other.example ",
  });
});

after(async () => {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
  if (originalAvatarDir === undefined) delete process.env.AVATAR_UPLOAD_DIR;
  else process.env.AVATAR_UPLOAD_DIR = originalAvatarDir;
  if (avatarDir) await rm(avatarDir, { recursive: true, force: true });
});

test("development permits both local origins with bearer auth and no credentials opt-in", async () => {
  for (const origin of ["http://127.0.0.1:5173", "http://localhost:5173"]) {
    const response = await fetch(`${developmentUrl}/protected`, {
      headers: { Origin: origin, Authorization: `Bearer ${token}` },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
    assert.equal(
      response.headers.get("access-control-allow-credentials"),
      null,
    );
    assert.match(response.headers.get("vary"), /\bOrigin\b/i);
  }
});

test("production allows only configured exact origins and still varies disallowed responses", async () => {
  for (const origin of ["https://forum.example", "https://other.example"]) {
    const response = await fetch(`${productionUrl}/protected`, {
      headers: { Origin: origin },
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
  }
  for (const origin of [
    "https://evil.example",
    "https://forum.example.evil.example",
    "http://localhost:5173",
    "null",
  ]) {
    const response = await fetch(`${productionUrl}/protected`, {
      headers: { Origin: origin, Authorization: `Bearer ${token}` },
    });
    // CORS is a browser read restriction, not an authorization firewall.
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
    assert.equal(
      response.headers.get("access-control-allow-credentials"),
      null,
    );
    assert.match(response.headers.get("vary"), /\bOrigin\b/i);
  }
});

test("preflight reflects Authorization and default methods without credentials", async () => {
  for (const origin of ["http://127.0.0.1:5173", "https://evil.example"]) {
    const response = await fetch(`${developmentUrl}/protected`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    assert.equal(response.status, 204);
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      origin.includes("127.0.0.1") ? origin : null,
    );
    assert.equal(
      response.headers.get("access-control-allow-methods"),
      "GET,HEAD,PUT,PATCH,POST,DELETE",
    );
    assert.equal(
      response.headers.get("access-control-allow-headers"),
      "authorization,content-type",
    );
    assert.equal(
      response.headers.get("access-control-allow-credentials"),
      null,
    );
    assert.match(response.headers.get("vary"), /\bOrigin\b/i);
    assert.match(
      response.headers.get("vary"),
      /\bAccess-Control-Request-Headers\b/i,
    );
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  }
});

test("requests without Origin work but still require authentication", async () => {
  const denied = await fetch(`${productionUrl}/protected`);
  assert.equal(denied.status, 401);
  const response = await fetch(`${productionUrl}/protected`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.match(response.headers.get("vary"), /\bOrigin\b/i);
});

test("production and other non-development modes reject missing or malformed origin lists", () => {
  for (const clientUrl of [
    undefined,
    "",
    "  ",
    "*",
    "https://*.example.com",
    "null",
    "https://forum.example/",
    "https://forum.example/path",
    "https://user:pass@forum.example",
    "https://forum.example?x=1",
    "https://forum.example#x",
    "ftp://forum.example",
    "https://forum.example,",
    ",https://forum.example",
  ]) {
    assert.throws(
      () =>
        configureHttpMiddleware(express(), {
          NODE_ENV: "production",
          CLIENT_URL: clientUrl,
        }),
      /CLIENT_URL/,
    );
  }
  assert.throws(
    () => configureHttpMiddleware(express(), { NODE_ENV: "test" }),
    /CLIENT_URL/,
  );
  assert.throws(
    () =>
      configureHttpMiddleware(express(), {
        NODE_ENV: "development",
        CLIENT_URL: "*",
      }),
    /CLIENT_URL/,
  );
  assert.doesNotThrow(() => configureHttpMiddleware(express(), {}));
});

test("Helmet headers preserve localhost HTTP and production HTTPS defaults", async () => {
  const local = await fetch(`${developmentUrl}/protected`);
  const production = await fetch(`${productionUrl}/protected`);
  for (const response of [local, production]) {
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(
      response.headers.get("cross-origin-resource-policy"),
      "same-origin",
    );
    assert.equal(response.headers.get("x-powered-by"), null);
    assert.match(
      response.headers.get("content-security-policy"),
      /default-src 'self'/,
    );
  }
  assert.equal(local.headers.get("strict-transport-security"), null);
  assert.doesNotMatch(
    local.headers.get("content-security-policy"),
    /upgrade-insecure-requests/,
  );
  assert.match(production.headers.get("strict-transport-security"), /max-age=/);
  assert.match(
    production.headers.get("content-security-policy"),
    /upgrade-insecure-requests/,
  );
});

test("both public avatar paths permit cross-origin embedding without broadening API CORS", async () => {
  for (const path of ["/avatars/avatar.png", "/uploads/avatars/avatar.png"]) {
    const response = await fetch(`${productionUrl}${path}`, {
      headers: { Origin: "https://external.example" },
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "avatar fixture");
    assert.equal(
      response.headers.get("cross-origin-resource-policy"),
      "cross-origin",
    );
    assert.equal(response.headers.get("access-control-allow-origin"), null);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  }
});

test("TRUST_PROXY makes req.ip the client address behind a proxy", async () => {
  const ipFor = async (env) => {
    const app = express();
    configureHttpMiddleware(app, env);
    app.get("/ip", (req, res) => res.json({ ip: req.ip }));
    const server = createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const response = await fetch(
        `http://127.0.0.1:${server.address().port}/ip`,
        { headers: { "X-Forwarded-For": "203.0.113.7" } },
      );
      return (await response.json()).ip;
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  };

  assert.equal(await ipFor({ TRUST_PROXY: "1" }), "203.0.113.7");
  assert.notEqual(await ipFor({}), "203.0.113.7");
  assert.throws(
    () => configureHttpMiddleware(express(), { TRUST_PROXY: "true" }),
    /TRUST_PROXY must be the number of proxy hops/,
  );
});
