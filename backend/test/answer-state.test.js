import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/config.js";
import { errorHandler } from "../src/middleware/error-handler.js";
import { getAnswersService } from "../src/api/answer/service/answer.service.js";

process.env.JWT_SECRET = "answer-state-test-secret";
const { default: answerRoutes } =
  await import("../src/api/answer/routes/answer.routes.js");
const originalExecute = db.execute;
let server;
let baseUrl;

before(async () => {
  const app = express();
  app.use("/api/answers", answerRoutes);
  app.use(errorHandler);
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/answers?questionId=12&page=2&limit=1`;
});

after(() => server?.close());
afterEach(() => {
  db.execute = originalExecute;
});

test("paginated answers return accepted status and the authenticated viewer's reactions", async () => {
  const queries = [];
  db.execute = async (sql, params) => {
    if (sql.includes("FROM users WHERE user_id = ? LIMIT 1")) {
      return [
        [{ user_id: params[0], role: "user", account_status: "active" }],
        [],
      ];
    }
    queries.push({ sql, params });
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 3 }], []];
    return [
      [
        {
          answer_id: 44,
          is_accepted: 1,
          vote_score: 1,
          user_vote: params[0] === 7 ? -1 : 0,
          user_reaction: params[0] === 7 ? "dislike" : null,
          love_count: 1,
          like_count: 1,
          dislike_count: 1,
        },
      ],
      [],
    ];
  };

  for (const viewer of [7, 8, null]) {
    const headers =
      viewer === null
        ? {}
        : {
            Authorization: `Bearer ${jwt.sign({ id: viewer }, process.env.JWT_SECRET)}`,
          };
    const response = await fetch(baseUrl, { headers });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.data[0].is_accepted, 1);
    assert.equal(result.data[0].user_reaction, viewer === 7 ? "dislike" : null);
    assert.equal(result.data[0].user_vote, viewer === 7 ? -1 : 0);
    assert.equal(result.data[0].dislike_count, 1);
    assert.equal(result.meta.page, 2);
    assert.equal(result.meta.totalPages, 3);
  }

  const selections = queries.filter(
    ({ sql }) => !sql.includes("COUNT(*) AS total"),
  );
  assert.equal(selections.length, 3);
  for (const [index, viewer] of [7, 8, null].entries()) {
    assert.deepEqual(selections[index].params, [viewer, viewer, 12, 1, 1]);
    for (const field of [
      "is_accepted",
      "vote_score",
      "user_vote",
      "user_reaction",
      "love_count",
      "like_count",
      "dislike_count",
    ]) {
      assert.match(selections[index].sql, new RegExp(`\\b${field}\\b`));
    }
    assert.match(selections[index].sql, /a\.moderation_status = 'visible'/);
  }
  const invalid = await fetch(baseUrl, {
    headers: { Authorization: "Bearer invalid" },
  });
  assert.equal(invalid.status, 401);
});

test("legacy vote schema fallback still filters hidden answers", async () => {
  const calls = [];
  db.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (calls.length === 1) {
      const error = new Error("missing vote table");
      error.code = "ER_NO_SUCH_TABLE";
      throw error;
    }
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 0 }], []];
    return [[], []];
  };
  const result = await getAnswersService(12, "newest", 1, 20, 7);
  assert.deepEqual(result.data, []);
  assert.match(calls[1].sql, /a\.moderation_status = 'visible'/);
  assert.deepEqual(calls[1].params, [12, 20, 0]);
});
