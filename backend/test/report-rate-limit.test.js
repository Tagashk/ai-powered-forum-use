import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/config.js";
import { errorHandler } from "../src/middleware/error-handler.js";

process.env.JWT_SECRET = "report-rate-limit-test-secret";
process.env.CHAT_RATE_LIMIT_MAX = "1";
let now = 1_000_000;
const originalNow = Date.now;
let reportRoutes;
let chatRateLimit;
let authenticateUser;
try {
  // The limiter captures its clock when the route module is imported.
  Date.now = () => now;
  ({ default: reportRoutes } =
    await import("../src/api/report/report.routes.js"));
  ({ chatRateLimit } = await import("../src/api/chat/chat.rateLimit.js"));
  ({ authenticateUser } = await import("../src/middleware/authentication.js"));
} finally {
  Date.now = originalNow;
}

const originalExecute = db.execute;
let server;
let baseUrl;
let banned = false;
let targetLookups = 0;
let inserts = 0;

before(async () => {
  db.execute = async (sql, params) => {
    if (sql.includes("FROM users WHERE user_id = ? LIMIT 1")) {
      return [
        [
          {
            user_id: params[0],
            role: "user",
            account_status: banned ? "banned" : "active",
          },
        ],
        [],
      ];
    }
    if (sql.includes("FROM questions WHERE question_id = ?")) {
      targetLookups += 1;
      return [[{ question_id: params[0] }], []];
    }
    if (sql.includes("INSERT INTO reports")) {
      inserts += 1;
      return [{ insertId: inserts }, []];
    }
    if (sql.includes("FROM reports") && sql.includes("WHERE reporter_id = ?")) {
      return [[{ report_id: 123, reporter_id: params[0] }], []];
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
  const app = express();
  app.use(express.json());
  app.use("/api/report", reportRoutes);
  app.post("/chat-limit-test", authenticateUser, chatRateLimit, (req, res) =>
    res.sendStatus(204),
  );
  app.use(errorHandler);
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  db.execute = originalExecute;
  if (server) await new Promise((resolve) => server.close(resolve));
});

const headersFor = (id) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id }, process.env.JWT_SECRET)}`,
});
const postReport = (headers, targetId = 42) =>
  fetch(`${baseUrl}/api/report`, {
    method: "POST",
    headers,
    body: JSON.stringify({ targetType: "question", targetId, reason: "spam" }),
  });

test("report creation is limited after authentication, independently per user and window", async () => {
  const user1 = headersFor(1);
  const user2 = headersFor(2);

  for (let i = 0; i < 12; i += 1) {
    assert.equal(
      (await postReport({ "Content-Type": "application/json" })).status,
      401,
    );
  }
  banned = true;
  for (let i = 0; i < 12; i += 1) {
    assert.equal((await postReport(user1)).status, 401);
  }
  banned = false;
  assert.equal(targetLookups, 0);

  // Exhaust a different limiter for the same user; report quota is independent.
  const chat = () =>
    fetch(`${baseUrl}/chat-limit-test`, { method: "POST", headers: user1 });
  assert.equal((await chat()).status, 204);
  assert.equal((await chat()).status, 429);

  for (let i = 0; i < 12; i += 1) {
    const response = await fetch(`${baseUrl}/api/report/mine`, {
      headers: user1,
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data[0].reporter_id, 1);
  }
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await postReport(user1, 100 + i)).status, 201);
  }
  assert.equal(inserts, 10);
  const blocked = await postReport(user1);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "600");
  assert.deepEqual(await blocked.json(), {
    success: false,
    msg: "You are submitting reports too quickly. Please wait 600 seconds and try again.",
  });
  assert.equal(targetLookups, 10);
  assert.equal(inserts, 10);
  assert.equal(
    (await postReport({ "Content-Type": "application/json" })).status,
    401,
  );
  assert.equal(
    (await fetch(`${baseUrl}/api/report/mine`, { headers: user1 })).status,
    200,
  );
  assert.equal((await postReport(user2)).status, 201);

  now += 599_000;
  const almostExpired = await postReport(user1);
  assert.equal(almostExpired.status, 429);
  assert.equal(almostExpired.headers.get("retry-after"), "1");
  now += 1_000;
  assert.equal((await postReport(user1)).status, 201);
  assert.equal(inserts, 12);
});
