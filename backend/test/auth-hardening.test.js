import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import jwt from "jsonwebtoken";
import { db } from "../db/config.js";
import { authenticateUser } from "../src/middleware/authentication.js";
import { createChatRateLimiter } from "../src/api/chat/chat.rateLimit.js";
import { sendVerificationEmail } from "../src/utils/mail/mailer.js";

const originalExecute = db.execute;
const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };

afterEach(() => {
  db.execute = originalExecute;
  globalThis.fetch = originalFetch;
  process.env = { ...originalEnv };
});

const userRow = (overrides = {}) => ({
  user_id: 7,
  first_name: "Test",
  last_name: "User",
  role: "user",
  account_status: "active",
  suspended_until: null,
  token_version: 0,
  ...overrides,
});

const authenticate = async (payload, row) => {
  db.execute = async () => [[row]];
  const req = {
    headers: {
      authorization: `Bearer ${jwt.sign(payload, process.env.JWT_SECRET)}`,
    },
  };
  let nextArg;
  await authenticateUser(req, {}, (arg) => {
    nextArg = arg;
  });
  return { req, error: nextArg };
};

test("tokens issued before a password reset are rejected", async () => {
  const { error } = await authenticate(
    { id: 7, tv: 0 },
    userRow({ token_version: 1 }),
  );
  assert.equal(error?.message, "Authentication invalid");
});

test("tokens matching the current token version are accepted", async () => {
  const { req, error } = await authenticate(
    { id: 7, tv: 2 },
    userRow({ token_version: 2 }),
  );
  assert.equal(error, undefined);
  assert.equal(req.user.id, 7);
});

test("tokens without a version count as version 0", async () => {
  const accepted = await authenticate({ id: 7 }, userRow());
  assert.equal(accepted.error, undefined);

  const revoked = await authenticate({ id: 7 }, userRow({ token_version: 1 }));
  assert.equal(revoked.error?.message, "Authentication invalid");
});

test("rate limiter can key anonymous requests by a custom key", () => {
  const limit = createChatRateLimiter({
    limit: 2,
    windowMs: 60_000,
    now: () => 1_000,
    keyFor: (req) => `ip:${req.ip}`,
  });
  const run = (ip) => {
    let nextArg;
    limit({ ip }, { set() {} }, (arg) => {
      nextArg = arg;
    });
    return nextArg;
  };

  assert.equal(run("1.1.1.1"), undefined);
  assert.equal(run("1.1.1.1"), undefined);
  assert.equal(run("1.1.1.1")?.statusCode, 429);
  assert.equal(run("2.2.2.2"), undefined);
});

test("verification email escapes HTML in the first name", async () => {
  process.env.BREVO_API_KEY = "test-key";
  process.env.MAIL_FROM_EMAIL = "noreply@example.test";
  let sent;
  globalThis.fetch = async (_url, init) => {
    sent = JSON.parse(init.body);
    return { ok: true };
  };

  await sendVerificationEmail({
    to: "user@example.test",
    firstName: '<a href="https://evil.example">Click</a>',
    token: "abc",
  });

  assert.ok(!sent.htmlContent.includes('<a href="https://evil.example">'));
  assert.ok(sent.htmlContent.includes("&lt;a href=&quot;https://evil.example"));
});

test("a schema missing auth columns fails loudly instead of skipping checks", async () => {
  const calls = [];
  db.execute = async (sql) => {
    calls.push(sql);
    const error = new Error("Unknown column 'account_status' in 'field list'");
    error.code = "ER_BAD_FIELD_ERROR";
    throw error;
  };
  const req = {
    headers: {
      authorization: `Bearer ${jwt.sign({ id: 7, tv: 0 }, process.env.JWT_SECRET)}`,
    },
  };
  let nextArg;
  await authenticateUser(req, {}, (arg) => {
    nextArg = arg;
  });

  assert.equal(nextArg?.code, "ER_BAD_FIELD_ERROR");
  assert.equal(req.user, undefined);
  assert.equal(calls.length, 1, "must not retry with a reduced query");
});
