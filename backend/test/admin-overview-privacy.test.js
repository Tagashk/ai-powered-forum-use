import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/config.js";
import { errorHandler } from "../src/middleware/error-handler.js";

process.env.JWT_SECRET = "overview-privacy-test-secret";
const { default: adminRoutes } =
  await import("../src/api/admin/admin.route/admin.routes.js");
const originalExecute = db.execute;
let server;
let baseUrl;

before(async () => {
  const app = express();
  app.use("/api/admin", adminRoutes);
  app.use(errorHandler);
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
});
after(() => server?.close());
afterEach(() => {
  db.execute = originalExecute;
});

test("staff overview does not select or expose email and user listing remains admin-only", async () => {
  let role = "moderator";
  let overviewQueries = 0;
  db.execute = async (sql) => {
    if (sql.includes("WHERE user_id = ? LIMIT 1")) {
      return [[{ user_id: 1, role, account_status: "active" }], []];
    }
    if (sql.includes("ORDER BY created_at DESC LIMIT 8")) {
      overviewQueries += 1;
      assert.doesNotMatch(sql, /\bemail\b/i);
      return [
        [{ user_id: 2, first_name: "A", last_name: "B", role: "user" }],
        [],
      ];
    }
    return [[{ total: 0 }], []];
  };
  const token = jwt.sign({ id: 1 }, process.env.JWT_SECRET);
  const headers = { Authorization: `Bearer ${token}` };
  assert.equal((await fetch(`${baseUrl}/overview`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/users`, { headers })).status, 403);
  for (role of ["moderator", "admin"]) {
    const response = await fetch(`${baseUrl}/overview`, { headers });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.recentUsers.length, 1);
    assert.equal(Object.hasOwn(data.recentUsers[0], "email"), false);
  }
  assert.equal(overviewQueries, 2);
});
