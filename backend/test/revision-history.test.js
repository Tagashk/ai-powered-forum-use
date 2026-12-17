import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readFile } from "node:fs/promises";
import express from "express";
import { db } from "../db/config.js";
import { updateAnswerService } from "../src/api/answer/service/answer.service.js";
import { updateQuestionService } from "../src/api/question/service/question.service.js";
import { createRevisionRouter } from "../src/api/revision/revision.routes.js";

const originalConnection = db.getConnection;
const originalExecute = db.execute;
afterEach(() => {
  db.getConnection = originalConnection;
  db.execute = originalExecute;
});

function connectionFor(respond) {
  const calls = [];
  const connection = {
    calls,
    beginTransaction: async () => calls.push({ operation: "begin" }),
    commit: async () => calls.push({ operation: "commit" }),
    rollback: async () => calls.push({ operation: "rollback" }),
    release: () => calls.push({ operation: "release" }),
    execute: async (sql, params) => {
      calls.push({ sql, params });
      return [await respond(sql, params), []];
    },
  };
  db.getConnection = async () => connection;
  return connection;
}

test("answer edit locks visible answer and parent, saves previous content, then commits", async () => {
  const old = "The previous answer is long enough.";
  const conn = connectionFor(async (sql) =>
    sql.includes("FROM answers a")
      ? [{ answer_id: 7, user_id: 3, content: old }]
      : { affectedRows: 1 },
  );
  db.execute = async () => [
    [{ answer_id: 7, content: "The new answer is long enough." }],
    [],
  ];
  await updateAnswerService(7, 3, {
    content: "The new answer is long enough.",
  });
  assert.match(conn.calls[1].sql, /FOR UPDATE/);
  assert.match(conn.calls[1].sql, /q\.moderation_status = 'visible'/);
  assert.match(conn.calls[2].sql, /INSERT INTO answer_revisions/);
  assert.deepEqual(conn.calls[2].params, [7, 3, old]);
  assert.match(conn.calls[3].sql, /UPDATE answers/);
  assert.deepEqual(
    conn.calls.slice(-2).map((call) => call.operation),
    ["commit", "release"],
  );
});

test("no-op answer edit creates no revision and failure rolls back", async () => {
  const content = "The previous answer is long enough.";
  let conn = connectionFor(async () => [{ answer_id: 7, user_id: 3, content }]);
  db.execute = async () => [[{ answer_id: 7, content }], []];
  await updateAnswerService(7, 3, { content });
  assert.equal(
    conn.calls.filter((call) => call.sql?.includes("INSERT")).length,
    0,
  );
  conn = connectionFor(async (sql) => {
    if (sql.includes("FROM answers a"))
      return [{ answer_id: 7, user_id: 3, content }];
    if (sql.includes("UPDATE answers")) throw new Error("update failed");
    return { affectedRows: 1 };
  });
  await assert.rejects(
    updateAnswerService(7, 3, { content: "Another answer is long enough." }),
    /update failed/,
  );
  assert.deepEqual(
    conn.calls.slice(-2).map((call) => call.operation),
    ["rollback", "release"],
  );
  assert.equal(
    conn.calls.some((call) => call.operation === "commit"),
    false,
  );
});

test("restore uses scoped revision and snapshots the pre-restore answer", async () => {
  const conn = connectionFor(async (sql) => {
    if (sql.includes("FROM answers a"))
      return [
        {
          answer_id: 7,
          user_id: 3,
          content: "Current answer content is long enough.",
        },
      ];
    if (sql.includes("FROM answer_revisions"))
      return [{ content: "Earlier answer content is long enough." }];
    return { affectedRows: 1 };
  });
  db.execute = async () => [[{ answer_id: 7 }], []];
  await updateAnswerService(7, 3, {}, 9);
  assert.match(conn.calls[2].sql, /revision_id = \? AND answer_id = \?/);
  assert.deepEqual(conn.calls[2].params, [9, 7]);
  assert.deepEqual(conn.calls[3].params, [
    7,
    3,
    "Current answer content is long enough.",
  ]);
  assert.deepEqual(conn.calls[4].params, [
    "Earlier answer content is long enough.",
    7,
  ]);
});

test("question content snapshot includes tags and rolls back if tag replacement fails", async () => {
  const conn = connectionFor(async (sql) => {
    if (sql.includes("FROM questions WHERE"))
      return [
        {
          question_id: 4,
          user_id: 3,
          title: "Old title",
          content: "Old question content",
        },
      ];
    if (sql.includes("SELECT t.name")) return [{ name: "old" }];
    if (sql.includes("DELETE FROM question_tags"))
      throw new Error("tag failure");
    return { affectedRows: 1 };
  });
  await assert.rejects(
    updateQuestionService("0123456789abcdef", 3, {
      title: "New title",
      tags: ["new"],
    }),
    /tag failure/,
  );
  assert.match(conn.calls[1].sql, /FOR UPDATE/);
  const snapshot = conn.calls.find((call) =>
    call.sql?.includes("INSERT INTO question_revisions"),
  );
  assert.deepEqual(snapshot.params, [
    4,
    3,
    "Old title",
    "Old question content",
    '["old"]',
  ]);
  assert.deepEqual(
    conn.calls.slice(-2).map((call) => call.operation),
    ["rollback", "release"],
  );
});

test("lifecycle-only question update creates no revision or embedding", async () => {
  const conn = connectionFor(async (sql) =>
    sql.includes("FROM questions WHERE")
      ? [
          {
            question_id: 4,
            user_id: 3,
            title: "Old title",
            content: "Old question content",
          },
        ]
      : { affectedRows: 1 },
  );
  db.execute = async () => [[{ question_id: 4 }], []];
  const result = await updateQuestionService("0123456789abcdef", 3, {
    isClosed: true,
  });
  assert.equal(result.embeddingStatus, "unchanged");
  assert.equal(
    conn.calls.some((call) => call.sql?.includes("question_revisions")),
    false,
  );
});

test("history endpoints require ownership, scope IDs, validate input, and respect visibility", async () => {
  const calls = [];
  let owner = 3;
  let visible = true;
  db.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("FROM answers a"))
      return [
        visible ? [{ id: 7, user_id: owner, content: "current" }] : [],
        [],
      ];
    if (
      sql.includes("FROM answer_revisions") &&
      sql.includes("revision_id = ?")
    )
      return [params[1] === 9 ? [{ revision_id: 9, content: "old" }] : [], []];
    if (sql.includes("FROM answer_revisions"))
      return [[{ revision_id: 9 }], []];
    throw new Error("Unexpected query");
  };
  const app = express();
  app.use((req, res, next) => {
    if (!req.headers.authorization) return res.sendStatus(401);
    req.user = { id: 3 };
    next();
  });
  app.use("/answers/:answerId/revisions", createRevisionRouter("answer"));
  app.use((err, req, res, next) =>
    res.status(err.statusCode || 500).json({ message: err.message }),
  );
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const root = `http://127.0.0.1:${server.address().port}/answers/7/revisions`;
  const get = (path = "") =>
    fetch(root + path, { headers: { authorization: "Bearer test" } });
  try {
    assert.equal((await fetch(root)).status, 401);
    assert.equal((await get()).status, 200);
    const compared = await (await get("/9/compare?to=current")).json();
    assert.equal(compared.data.from.content, "old");
    assert.equal(compared.data.to.content, "current");
    assert.equal((await get("/10")).status, 404);
    assert.equal((await get("/1%20OR%201=1")).status, 400);
    assert.equal((await get("?limit=101")).status, 400);
    owner = 8;
    assert.equal((await get("/9")).status, 403);
    visible = false;
    assert.equal((await get("/9")).status, 404);
    assert.match(calls[0].sql, /q\.moderation_status = 'visible'/);
    assert.ok(
      calls.some(
        (call) =>
          call.sql.includes("answer_id = ? AND revision_id = ?") &&
          call.params[0] === 7,
      ),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("fresh schema drops revision tables before rebuilding and migration is incremental", async () => {
  const schema = await readFile(
    new URL("../db/schema.sql", import.meta.url),
    "utf8",
  );
  const migration = await readFile(
    new URL("../db/migrations/009_revision_history.sql", import.meta.url),
    "utf8",
  );
  for (const table of ["question_revisions", "answer_revisions"]) {
    assert.ok(schema.includes("DROP TABLE IF EXISTS `" + table + "`"));
    assert.ok(schema.includes("CREATE TABLE `" + table + "`"));
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
  assert.doesNotMatch(migration, /DROP TABLE/i);
});
