import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/config.js";
import {
  createReportService,
  listMyReportsService,
} from "../src/api/report/report.service.js";
import {
  getPrivateReportEvidenceService,
  listAdminReportsService,
  resolveAdminReportService,
} from "../src/api/admin/admin.service/admin.service.js";
import { errorHandler } from "../src/middleware/error-handler.js";

process.env.JWT_SECRET = "private-report-test-secret";
const { default: adminRoutes } =
  await import("../src/api/admin/admin.route/admin.routes.js");
const { default: reportRoutes } =
  await import("../src/api/report/report.routes.js");
const originalGetConnection = db.getConnection;
const originalExecute = db.execute;
let server;
let baseUrl;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes);
  app.use("/api/report", reportRoutes);
  app.use(errorHandler);
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());
afterEach(() => {
  db.getConnection = originalGetConnection;
  db.execute = originalExecute;
});

const setupConnection = (handler) => {
  const calls = [];
  const state = { committed: false, rolledBack: false, released: false };
  db.getConnection = async () => ({
    async beginTransaction() {},
    async execute(sql, params) {
      calls.push({ sql, params });
      return [await handler(sql, params), []];
    },
    async commit() {
      state.committed = true;
    },
    async rollback() {
      state.rolledBack = true;
    },
    release() {
      state.released = true;
    },
  });
  return { calls, state };
};

const payload = {
  reporterId: 1,
  targetType: "private_message",
  targetId: 25,
  conversationId: 7,
  reason: "harassment",
};
const date = new Date("2026-01-01T00:00:00Z");

test("private report captures limited, redacted, detached snapshot in one transaction", async () => {
  const anchor = {
    message_id: 25,
    sender_id: 2,
    content: "Email me at jane@example.com",
    created_at: date,
  };
  const { calls, state } = setupConnection((sql) => {
    if (sql.includes("FROM private_conversations"))
      return [{ user_low_id: 1, user_high_id: 2 }];
    if (sql.includes("FROM users WHERE user_id = ? FOR UPDATE"))
      return [{ user_id: 1 }];
    if (sql.includes("message_id = ? AND deleted_at")) return [anchor];
    if (sql.includes("created_at < ?"))
      return [
        { message_id: 24, sender_id: 1, content: "hello", created_at: date },
      ];
    if (sql.includes("created_at > ?")) return [];
    if (sql.includes("INSERT INTO reports")) return { insertId: 91 };
    if (sql.includes("INSERT INTO private_message_report_evidence"))
      return { affectedRows: 1 };
    throw new Error(`unexpected query ${sql}`);
  });
  const result = await createReportService(payload);
  const evidence = calls.find(({ sql }) =>
    sql.includes("INSERT INTO private_message_report_evidence"),
  );
  const snapshot = JSON.parse(evidence.params[3]);
  assert.equal(result.reportId, 91);
  assert.equal(snapshot.messages[1].content, "Email me at [redacted email]");
  assert.equal(snapshot.messages.length, 2);
  assert.deepEqual(evidence.params.slice(0, 3), [91, 7, 25]);
  const locks = calls.filter(({ sql }) => sql.includes("FOR UPDATE"));
  assert.deepEqual(
    locks.slice(0, 2).map(({ params }) => params[0]),
    [1, 2],
  );
  assert.match(locks[2].sql, /FROM private_conversations/);
  assert.match(locks[3].sql, /FROM private_messages/);
  assert.ok(
    calls
      .filter(
        ({ sql }) =>
          sql.includes("created_at < ?") || sql.includes("created_at > ?"),
      )
      .every(
        ({ sql }) =>
          sql.includes("LIMIT 5") && sql.includes("deleted_at IS NULL"),
      ),
  );
  anchor.content = "changed after reporting";
  assert.equal(
    JSON.parse(evidence.params[3]).messages[1].content,
    "Email me at [redacted email]",
  );
  assert.deepEqual(state, {
    committed: true,
    rolledBack: false,
    released: true,
  });
});

test("private scope rejects outsiders, wrong user, missing, deleted, own and foreign messages", async () => {
  for (const scenario of [
    "outsider",
    "wrong-user",
    "missing",
    "deleted",
    "own",
    "foreign",
  ]) {
    const { state, calls } = setupConnection((sql, params) => {
      if (sql.includes("FROM private_conversations"))
        return scenario === "outsider"
          ? []
          : [{ user_low_id: 1, user_high_id: 2 }];
      if (sql.includes("FROM users WHERE user_id = ? FOR UPDATE"))
        return [{ user_id: 1 }];
      if (sql.includes("message_id = ? AND deleted_at")) {
        assert.deepEqual(params, [7, 25]);
        if (["missing", "deleted"].includes(scenario)) return [];
        return [
          {
            message_id: 25,
            sender_id: scenario === "own" ? 1 : 3,
            content: "secret",
            created_at: date,
          },
        ];
      }
      throw new Error("must not persist invalid report");
    });
    const input =
      scenario === "wrong-user"
        ? { ...payload, targetType: "user", targetId: 3 }
        : payload;
    await assert.rejects(createReportService(input));
    assert.equal(state.rolledBack, true, scenario);
    assert.equal(state.committed, false, scenario);
    assert.equal(
      calls.some(({ sql }) => sql.includes("INSERT INTO reports")),
      false,
    );
  }
  await assert.rejects(
    createReportService({ ...payload, targetType: "user", targetId: 1 }),
    /yourself/,
  );
  await assert.rejects(
    createReportService({ ...payload, conversationId: null }),
    /conversation ID/,
  );
  await assert.rejects(
    createReportService({ ...payload, conversationId: undefined }),
    /conversation ID/,
  );
});

test("private report fails closed if conversation participants change before locking", async () => {
  const { calls, state } = setupConnection((sql, params) => {
    if (sql.includes("FROM private_conversations")) {
      return [
        { user_low_id: 1, user_high_id: sql.includes("FOR UPDATE") ? 3 : 2 },
      ];
    }
    if (sql.includes("FROM users")) return [{ user_id: params[0] }];
    throw new Error("must not read or write private messages");
  });
  await assert.rejects(createReportService(payload), /Conversation not found/);
  assert.equal(state.rolledBack, true);
  assert.equal(
    calls.some(({ sql }) => sql.includes("private_messages")),
    false,
  );
});

test("scoped user report uses only recent visible conversation messages and rolls back if evidence fails", async () => {
  const { calls, state } = setupConnection((sql) => {
    if (sql.includes("FROM private_conversations"))
      return [{ user_low_id: 1, user_high_id: 2 }];
    if (sql.includes("FROM users WHERE user_id = ? FOR UPDATE"))
      return [{ user_id: 1 }];
    if (sql.includes("FROM private_messages"))
      return [
        { message_id: 25, sender_id: 2, content: "hello", created_at: date },
      ];
    if (sql.includes("INSERT INTO reports")) return { insertId: 91 };
    if (sql.includes("INSERT INTO private_message_report_evidence"))
      throw new Error("evidence unavailable");
    throw new Error("unexpected query");
  });
  await assert.rejects(
    createReportService({ ...payload, targetType: "user", targetId: 2 }),
    /evidence unavailable/,
  );
  assert.match(
    calls.find(({ sql }) => sql.includes("FROM private_messages")).sql,
    /deleted_at IS NULL[\s\S]*LIMIT 10/,
  );
  assert.equal(state.rolledBack, true);
  assert.equal(state.committed, false);
});

test("report lists select no evidence payload or message content", async () => {
  const queries = [];
  db.execute = async (sql) => {
    queries.push(sql);
    return [[], []];
  };
  await listAdminReportsService({ targetType: "private_message" });
  await listMyReportsService(1);
  assert.match(
    queries[0],
    /EXISTS \(SELECT 1 FROM private_message_report_evidence/,
  );
  for (const sql of queries)
    assert.doesNotMatch(sql, /context_json|private_messages|\bemail\b/i);
});

test("evidence endpoint requires staff, audits every successful view, and fails closed", async () => {
  let role = "user";
  let failAudit = false;
  let hasEvidence = true;
  let audits = 0;
  db.execute = async (sql) => {
    assert.match(sql, /FROM users WHERE user_id = \? LIMIT 1/);
    return [[{ user_id: 9, role, account_status: "active" }], []];
  };
  const { calls, state } = setupConnection((sql, params) => {
    if (sql.includes("FROM private_message_report_evidence"))
      return hasEvidence
        ? [
            {
              conversation_id: 7,
              message_id: 25,
              context_json: JSON.stringify({
                messages: [{ content: "private text" }],
              }),
              captured_at: date,
            },
          ]
        : [];
    if (sql.includes("INSERT INTO moderation_audit_logs")) {
      audits += 1;
      assert.equal(JSON.stringify(params).includes("private text"), false);
      if (failAudit) {
        const error = new Error("audit unavailable");
        error.code = "ER_NO_SUCH_TABLE";
        throw error;
      }
      return { insertId: 1 };
    }
    throw new Error("unexpected query");
  });
  const headers = {
    Authorization: `Bearer ${jwt.sign({ id: 9 }, process.env.JWT_SECRET)}`,
  };
  assert.equal(
    (await fetch(`${baseUrl}/api/admin/reports/91/private-evidence`)).status,
    401,
  );
  assert.equal(
    (
      await fetch(`${baseUrl}/api/admin/reports/91/private-evidence`, {
        headers,
      })
    ).status,
    403,
  );
  assert.equal(calls.length, 0);
  for (role of ["moderator", "admin"]) {
    const response = await fetch(
      `${baseUrl}/api/admin/reports/91/private-evidence`,
      { headers },
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(
      (await response.json()).data.context.messages[0].content,
      "private text",
    );
  }
  assert.equal(audits, 2);
  hasEvidence = false;
  assert.equal(
    (
      await fetch(`${baseUrl}/api/admin/reports/91/private-evidence`, {
        headers,
      })
    ).status,
    404,
  );
  hasEvidence = true;
  failAudit = true;
  await assert.rejects(
    getPrivateReportEvidenceService({ reportId: 91, actorId: 9 }),
    /audit unavailable/,
  );
  assert.equal(state.rolledBack, true);
});

test("message report actions cannot target users; ordinary actions use one connection and rollback", async () => {
  let targetType = "private_message";
  let failUpdate = false;
  const { calls, state } = setupConnection((sql) => {
    if (sql.includes("FROM reports WHERE report_id"))
      return [
        {
          report_id: 91,
          target_type: targetType,
          target_id: 25,
          status: "pending",
        },
      ];
    if (sql.includes("SELECT question_id FROM questions"))
      return [{ question_id: 25 }];
    if (sql.includes("UPDATE questions")) return { affectedRows: 1 };
    if (sql.includes("UPDATE reports") && failUpdate)
      throw new Error("report update failed");
    return { affectedRows: 1 };
  });
  db.execute = async () => {
    throw new Error("pool execute must not be used");
  };
  await assert.rejects(
    resolveAdminReportService({
      reportId: 91,
      actorId: 9,
      status: "resolved",
      action: "ban",
    }),
    /Invalid action/,
  );
  assert.equal(
    calls.some(({ sql }) => /UPDATE users/.test(sql)),
    false,
  );
  await resolveAdminReportService({
    reportId: 91,
    actorId: 9,
    status: "resolved",
    action: "none",
  });
  targetType = "question";
  failUpdate = true;
  await assert.rejects(
    resolveAdminReportService({
      reportId: 91,
      actorId: 9,
      status: "resolved",
      action: "hide",
    }),
    /report update failed/,
  );
  const questionUpdate = calls.find(({ sql }) =>
    sql.includes("UPDATE questions"),
  );
  assert.equal(questionUpdate.params[0], "hidden");
  assert.equal(state.rolledBack, true);
});

test("HTTP report controller does not ignore a supplied invalid conversation scope", async () => {
  db.execute = async () => [
    [{ user_id: 1, role: "user", account_status: "active" }],
    [],
  ];
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${jwt.sign({ id: 1 }, process.env.JWT_SECRET)}`,
  };
  const response = await fetch(`${baseUrl}/api/report`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      targetType: "user",
      targetId: 2,
      reason: "harassment",
      conversationId: null,
    }),
  });
  assert.equal(response.status, 400);
});
