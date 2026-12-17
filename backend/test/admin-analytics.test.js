import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/config.js";
import { BadRequestError } from "../src/utils/errors/index.js";
import {
  getAdminAnalyticsService,
  validateAnalyticsRange,
} from "../src/api/admin/admin.service/analytics.service.js";
import { errorHandler } from "../src/middleware/error-handler.js";
import { createTestConnection } from "../test-support/mysql-test-config.js";

process.env.JWT_SECRET = "analytics-test-secret";
const { default: adminRoutes } =
  await import("../src/api/admin/admin.route/admin.routes.js");
const originalExecute = db.execute;
const originalGetConnection = db.getConnection;
let server;
let baseUrl;

before(async () => {
  const app = express();
  app.use("/api/admin", adminRoutes);
  app.use(errorHandler);
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/admin/analytics`;
});
after(() => server?.close());
afterEach(() => {
  db.execute = originalExecute;
  db.getConnection = originalGetConnection;
});

function mockAnalytics(results = [[], [], [], [], [{ count: 0 }], []]) {
  const queries = [];
  const session = [];
  let released = false;
  db.getConnection = async () => ({
    query: async (sql, params) => {
      session.push({ sql, params });
      return sql.startsWith("SELECT")
        ? [[{ time_zone: "SYSTEM" }], []]
        : [[], []];
    },
    execute: async (sql, params) => {
      assert.equal((sql.match(/\?/g) || []).length, params.length);
      queries.push({ sql, params });
      return [results[queries.length - 1], []];
    },
    release: () => {
      released = true;
    },
    destroy: () => {
      throw new Error("unexpected destroy");
    },
  });
  return { queries, session, isReleased: () => released };
}

test("date validation rejects missing, malformed, impossible, reversed, repeated and oversized ranges", () => {
  for (const range of [
    {},
    { startDate: "2024-2-01", endDate: "2024-02-02" },
    { startDate: "2023-02-29", endDate: "2023-03-01" },
    { startDate: ["2024-01-01", "2024-01-02"], endDate: "2024-01-02" },
    { startDate: "2024-03-01", endDate: "2024-02-29" },
    { startDate: "2024-01-01", endDate: "2024-12-31" },
    { startDate: "2024-01-01", endDate: "9999-12-31" },
  ])
    assert.throws(() => validateAnalyticsRange(range), BadRequestError);
  assert.equal(
    validateAnalyticsRange({ startDate: "2024-02-29", endDate: "2024-02-29" })
      .endExclusive,
    Date.parse("2024-03-01T00:00:00Z"),
  );
  assert.doesNotThrow(() =>
    validateAnalyticsRange({ startDate: "2024-01-01", endDate: "2024-12-30" }),
  );
});

test("analytics zero-fills UTC days, converts counts and uses half-open parameterized visible-content queries", async () => {
  const mock = mockAnalytics([
    [{ day: "2024-02-29", count: 2 }],
    [{ day: "2024-02-29", count: 3, unanswered: "1" }],
    [{ day: "2024-03-01", count: 4 }],
    [
      { day: "2024-02-29", count: 2 },
      { day: "2024-03-01", count: 2 },
    ],
    [{ count: 3 }],
    [{ name: "javascript", count: 3 }],
  ]);
  const result = await getAdminAnalyticsService({
    startDate: "2024-02-29",
    endDate: "2024-03-02",
  });
  assert.deepEqual(result.totals, {
    signups: 2,
    questions: 3,
    answers: 4,
    unanswered: 1,
    activeUsers: 3,
  });
  assert.deepEqual(result.daily[2], {
    date: "2024-03-02",
    signups: 0,
    activeUsers: 0,
    questions: 0,
    answers: 0,
    unanswered: 0,
  });
  assert.deepEqual(result.topics, [{ name: "javascript", count: 3 }]);
  for (const { params } of mock.queries) {
    assert.deepEqual(params.slice(0, 2), [
      "2024-02-29 00:00:00",
      "2024-03-03 00:00:00",
    ]);
  }
  assert.match(
    mock.queries[1].sql,
    /NOT EXISTS[\s\S]*a\.moderation_status = 'visible'/,
  );
  assert.match(
    mock.queries[2].sql,
    /q\.moderation_status = 'visible'[\s\S]*a\.moderation_status = 'visible'/,
  );
  assert.match(mock.queries[3].sql, /UNION SELECT/);
  assert.match(mock.queries[4].sql, /COUNT\(DISTINCT user_id\)/);
  assert.match(mock.queries[5].sql, /LIMIT 10/);
  assert.deepEqual(
    mock.session.map((entry) => entry.sql),
    [
      "SELECT @@session.time_zone AS time_zone",
      "SET time_zone = '+00:00'",
      "SET time_zone = ?",
    ],
  );
  assert.deepEqual(mock.session[2].params, ["SYSTEM"]);
  assert.equal(mock.isReleased(), true);
});

test("analytics route requires authentication and moderator or admin authorization before querying", async () => {
  let role = "user";
  db.execute = async () => [
    [{ user_id: 1, role, account_status: "active" }],
    [],
  ];
  const mock = mockAnalytics();
  const token = jwt.sign({ id: 1 }, process.env.JWT_SECRET);
  const url = `${baseUrl}?startDate=2024-02-29&endDate=2024-03-01`;
  assert.equal((await fetch(url)).status, 401);
  assert.equal(
    (await fetch(url, { headers: { Authorization: "Bearer invalid" } })).status,
    401,
  );
  assert.equal(
    (await fetch(url, { headers: { Authorization: `Bearer ${token}` } }))
      .status,
    403,
  );
  assert.equal(mock.queries.length, 0);
  for (role of ["moderator", "admin"]) {
    // Each successful request gets a fresh mocked query sequence.
    mockAnalytics();
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.daily.length, 2);
    assert.deepEqual(Object.keys(body.data).sort(), [
      "daily",
      "endDate",
      "startDate",
      "topics",
      "totals",
    ]);
  }
  const invalid = await fetch(
    `${baseUrl}?startDate=2024-02-30&endDate=2024-03-01`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  assert.equal(invalid.status, 400);
});

test(
  "MySQL aggregates visibility, distinct authors and UTC boundaries",
  { skip: process.env.ANALYTICS_MYSQL_TESTS !== "1" },
  async () => {
    const connection = await createTestConnection();
    try {
      await connection.query("SET time_zone = '+00:00'");
      await connection.query(
        "CREATE TEMPORARY TABLE users (user_id INT, created_at TIMESTAMP)",
      );
      await connection.query(
        "CREATE TEMPORARY TABLE questions (question_id INT, user_id INT, moderation_status VARCHAR(10), created_at TIMESTAMP)",
      );
      await connection.query(
        "CREATE TEMPORARY TABLE answers (answer_id INT, question_id INT, user_id INT, moderation_status VARCHAR(10), created_at TIMESTAMP)",
      );
      await connection.query(
        "CREATE TEMPORARY TABLE tags (tag_id INT, name VARCHAR(32))",
      );
      await connection.query(
        "CREATE TEMPORARY TABLE question_tags (question_id INT, tag_id INT)",
      );
      await connection.query(
        "INSERT INTO users VALUES (1, '2024-02-29 00:00:00'), (2, '2024-03-01 23:59:59'), (3, '2024-03-02 00:00:00')",
      );
      await connection.query(
        "INSERT INTO questions VALUES (1, 1, 'visible', '2024-02-29 00:00:00'), (2, 2, 'hidden', '2024-02-29 01:00:00'), (3, 2, 'visible', '2024-03-01 23:59:59'), (4, 3, 'visible', '2024-02-28 23:59:59'), (5, 4, 'visible', '2024-03-01 12:00:00')",
      );
      // MySQL cannot reopen one temporary table twice in the activity UNION.
      await connection.query(
        "CREATE TEMPORARY TABLE analytics_parent_questions AS SELECT * FROM questions",
      );
      await connection.query(
        "INSERT INTO answers VALUES (1, 1, 1, 'visible', '2024-02-29 12:00:00'), (2, 1, 2, 'visible', '2024-03-01 12:00:00'), (3, 2, 3, 'visible', '2024-03-01 12:00:00'), (4, 3, 3, 'hidden', '2024-03-01 12:00:00'), (5, 4, 3, 'visible', '2024-03-01 12:00:00'), (6, 3, 3, 'visible', '2024-03-02 00:00:00'), (7, 5, 3, 'hidden', '2024-03-01 12:00:00')",
      );
      await connection.query(
        "INSERT INTO tags VALUES (1, 'javascript'), (2, 'react')",
      );
      await connection.query(
        "INSERT INTO question_tags VALUES (1, 1), (1, 2), (2, 1), (3, 1), (5, 1)",
      );
      await connection.query("SET time_zone = '+09:00'");
      db.getConnection = async () => ({
        query: connection.query.bind(connection),
        execute: (sql, params) =>
          connection.execute(
            sql.includes("UNION SELECT")
              ? sql.replace(
                  "JOIN questions q",
                  "JOIN analytics_parent_questions q",
                )
              : sql,
            params,
          ),
        release: () => {},
        destroy: () => connection.destroy(),
      });
      const result = await getAdminAnalyticsService({
        startDate: "2024-02-29",
        endDate: "2024-03-01",
      });
      assert.deepEqual(result.totals, {
        signups: 2,
        questions: 3,
        answers: 3,
        unanswered: 1,
        activeUsers: 4,
      });
      assert.deepEqual(
        result.daily.map(({ activeUsers }) => activeUsers),
        [1, 3],
      );
      assert.deepEqual(result.topics, [
        { name: "javascript", count: 3 },
        { name: "react", count: 1 },
      ]);
      const [[zone]] = await connection.query(
        "SELECT @@session.time_zone AS time_zone",
      );
      assert.equal(zone.time_zone, "+09:00");
    } finally {
      // Destroy the connection so temporary tables cannot leak to the pool.
      connection.destroy();
    }
  },
);
