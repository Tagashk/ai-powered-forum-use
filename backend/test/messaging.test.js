import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/config.js";
import { errorHandler } from "../src/middleware/error-handler.js";
import { BadRequestError, NotFoundError } from "../src/utils/errors/index.js";
import * as messaging from "../src/api/messaging/messaging.service.js";
import { createNotificationService } from "../src/api/notification/notification.service.js";
import { getPublicProfileService } from "../src/api/profile/profile.service.js";

process.env.JWT_SECRET = "messaging-isolated-test-secret";
const { default: routes } =
  await import("../src/api/messaging/messaging.routes.js");
const originalExecute = db.execute;
const originalGetConnection = db.getConnection;
let server, base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/messages", routes);
  app.use(errorHandler);
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  base = `http://127.0.0.1:${server.address().port}/api/messages`;
});
after(() => server?.close());
afterEach(() => {
  db.execute = originalExecute;
  db.getConnection = originalGetConnection;
});

const memberRow = { conversation_id: 10, user_low_id: 2, user_high_id: 9 };
const messageRow = {
  message_id: 23,
  conversation_id: 10,
  sender_id: 9,
  content: "hello",
  created_at: "now",
  edited_at: null,
  deleted_at: null,
  read_at: null,
};

const mockTransaction = (handle) => {
  const calls = [];
  const state = { committed: false, rolledBack: false, released: false };
  db.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {
      state.committed = true;
    },
    rollback: async () => {
      state.rolledBack = true;
    },
    release: () => {
      state.released = true;
    },
    execute: async (sql, params) => {
      calls.push({ sql, params });
      return [await handle(sql, params), []];
    },
  });
  return { calls, state };
};

test("every route requires authentication; invalid inputs stop before messaging queries", async () => {
  const paths = [
    "/conversations",
    "/conversations/10",
    "/conversations/10/messages",
    "/conversations/10/read",
    "/23",
    "/block/2",
    "/blocked-users",
    "/unread-count",
  ];
  for (const path of paths)
    assert.equal((await fetch(base + path)).status, 401);
  db.execute = async (sql, params) => {
    assert.match(sql, /FROM users WHERE user_id/);
    return [[{ user_id: params[0], account_status: "active" }], []];
  };
  db.getConnection = async () => {
    throw new Error("must not reach database");
  };
  const headers = {
    Authorization: `Bearer ${jwt.sign({ id: 9 }, process.env.JWT_SECRET)}`,
    "Content-Type": "application/json",
  };
  for (const value of ["", "   ", "x".repeat(4001), 123]) {
    const response = await fetch(base + "/conversations/10/messages", {
      method: "POST",
      headers,
      body: JSON.stringify({ content: value, senderId: 2 }),
    });
    assert.equal(response.status, 400);
  }
  assert.equal(
    (await fetch(base + "/conversations/0/messages?before=0", { headers }))
      .status,
    400,
  );
});

test("nonmembers cannot inspect conversations, messages, mark read, send, edit or delete", async () => {
  db.execute = async () => [[], []];
  await assert.rejects(messaging.getConversation(7, 10), NotFoundError);
  await assert.rejects(
    messaging.listMessages(7, 10, { before: null, limit: 5 }),
    NotFoundError,
  );
  const { calls, state } = mockTransaction(() => []);
  for (const op of [
    () => messaging.sendMessage(7, 10, "x"),
    () => messaging.markRead(7, 10),
    () => messaging.changeMessage(7, 23, "x"),
    () => messaging.changeMessage(7, 23, null, true),
  ]) {
    await assert.rejects(op(), NotFoundError);
  }
  assert.ok(
    calls.every(({ sql }) =>
      /user_low_id = \? OR .*user_high_id = \?/.test(sql),
    ),
  );
  assert.ok(state.rolledBack);
});

test("sending locks users in sorted order, checks both block directions and inserts notification on same transaction", async () => {
  const { calls, state } = mockTransaction((sql, params) => {
    if (sql.includes("SELECT conversation_id, user_low_id")) return [memberRow];
    if (sql.includes("FROM users"))
      return [{ user_id: params[0], account_status: "active" }];
    if (sql.includes("FROM blocked_users")) return [];
    if (sql.startsWith("INSERT INTO private_messages")) return { insertId: 23 };
    if (sql.startsWith("INSERT INTO notifications")) return { insertId: 42 };
    if (sql.startsWith("SELECT message_id")) return [messageRow];
    return { affectedRows: 1 };
  });
  assert.deepEqual(await messaging.sendMessage(9, 10, "hello"), {
    messageId: 23,
    conversationId: 10,
    senderId: 9,
    content: "hello",
    createdAt: "now",
    editedAt: null,
    deletedAt: null,
    readAt: null,
  });
  assert.deepEqual(
    calls.filter((c) => c.sql.includes("FROM users")).map((c) => c.params[0]),
    [2, 9],
  );
  const locks = calls.filter((c) => c.sql.includes("FOR UPDATE"));
  assert.deepEqual(
    locks.slice(0, 2).map((c) => c.params[0]),
    [2, 9],
  );
  assert.match(
    locks.find((c) => c.sql.includes("private_conversations")).sql,
    /FOR UPDATE/,
  );
  assert.ok(
    calls.indexOf(locks.find((c) => c.sql.includes("private_conversations"))) <
      calls.findIndex((c) => c.sql.startsWith("INSERT INTO private_messages")),
  );
  const block = calls.find((c) => c.sql.includes("FROM blocked_users"));
  assert.deepEqual(block.params, [2, 9, 9, 2]);
  assert.match(block.sql, /FOR UPDATE/);
  const notification = calls.find((c) =>
    c.sql.startsWith("INSERT INTO notifications"),
  );
  assert.deepEqual(notification.params, [2, 9, "private_message", 23]);
  assert.equal(state.committed, true);
  assert.equal(state.released, true);
});

test("blocked send and inactive participants fail generically in both directions", async () => {
  for (const sender of [2, 9]) {
    const { calls, state } = mockTransaction((sql, params) => {
      if (sql.includes("SELECT conversation_id, user_low_id"))
        return [memberRow];
      if (sql.includes("FROM users"))
        return [{ user_id: params[0], account_status: "active" }];
      if (sql.includes("FROM blocked_users")) return [{ blocker_id: 2 }];
      throw new Error("unexpected write");
    });
    await assert.rejects(
      messaging.sendMessage(sender, 10, "x"),
      (error) =>
        error instanceof BadRequestError &&
        error.message === "Messaging is unavailable for this user",
    );
    assert.equal(state.rolledBack, true);
    assert.equal(
      calls.some((call) => call.sql.includes("INSERT INTO private_messages")),
      false,
    );
  }
  mockTransaction((sql) =>
    sql.includes("FROM users")
      ? [{ user_id: 2, account_status: "banned" }]
      : [],
  );
  await assert.rejects(messaging.setBlock(9, 2, true), BadRequestError);
});

test("notification insert failure rolls back the message; private notifications require a transaction", async () => {
  const { state } = mockTransaction((sql, params) => {
    if (sql.includes("SELECT conversation_id, user_low_id")) return [memberRow];
    if (sql.includes("FROM users"))
      return [{ user_id: params[0], account_status: "active" }];
    if (sql.includes("FROM blocked_users")) return [];
    if (sql.startsWith("INSERT INTO private_messages")) return { insertId: 23 };
    if (sql.startsWith("INSERT INTO notifications"))
      throw new Error("insert failed");
    return { affectedRows: 1 };
  });
  await assert.rejects(messaging.sendMessage(9, 10, "secret"));
  assert.equal(state.rolledBack, true);
  assert.equal(state.committed, false);
  await assert.rejects(
    createNotificationService({
      recipientId: 2,
      actorId: 9,
      type: "private_message",
      privateMessageId: 23,
    }),
  );
});

test("read updates only incoming unread messages and recipient notifications within one transaction", async () => {
  const { calls, state } = mockTransaction((sql, params) => {
    if (sql.includes("SELECT conversation_id, user_low_id")) return [memberRow];
    if (sql.includes("FROM users"))
      return [{ user_id: params[0], account_status: "active" }];
    return { affectedRows: 0 };
  });
  assert.deepEqual(await messaging.markRead(2, 10), {
    conversationId: 10,
    read: true,
  });
  const update = calls.find((c) => c.sql.includes("UPDATE private_messages"));
  assert.match(update.sql, /sender_id <> \?.*read_at IS NULL/s);
  assert.deepEqual(update.params, [10, 2]);
  const notifications = calls.find((c) =>
    c.sql.includes("UPDATE notifications"),
  );
  assert.deepEqual(notifications.params, [2, 10, 2]);
  assert.match(notifications.sql, /private_message_id/);
  assert.equal(state.committed, true);
});

test("editing and deleting lock participants and conversation before the message", async () => {
  for (const remove of [false, true]) {
    const { calls, state } = mockTransaction((sql, params) => {
      if (sql.includes("SELECT m.conversation_id")) return [memberRow];
      if (sql.includes("SELECT conversation_id, user_low_id"))
        return [memberRow];
      if (sql.includes("FROM users"))
        return [{ user_id: params[0], account_status: "active" }];
      if (sql.startsWith("SELECT message_id")) return [messageRow];
      return { affectedRows: 1 };
    });
    await messaging.changeMessage(9, 23, "edited", remove);
    const locks = calls.filter((call) => call.sql.includes("FOR UPDATE"));
    assert.deepEqual(
      locks.slice(0, 2).map((call) => call.params[0]),
      [2, 9],
    );
    assert.match(locks[2].sql, /FROM private_conversations/);
    assert.ok(
      calls.indexOf(locks[2]) <
        calls.findIndex((call) =>
          call.sql.startsWith("UPDATE private_messages"),
        ),
    );
    assert.equal(state.committed, true);
  }
});

test("message pagination returns chronological, redacted results with an exclusive cursor", async () => {
  const calls = [];
  db.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("SELECT conversation_id, user_low_id"))
      return [[memberRow], []];
    return [
      [
        { ...messageRow, message_id: 30 },
        {
          ...messageRow,
          message_id: 29,
          deleted_at: "gone",
          content: "must not leak",
        },
        { ...messageRow, message_id: 28 },
      ],
      [],
    ];
  };
  const result = await messaging.listMessages(2, 10, {
    before: "31",
    limit: 2,
  });
  assert.deepEqual(
    result.data.map((m) => m.messageId),
    [29, 30],
  );
  assert.equal(result.data[0].content, null);
  assert.deepEqual(result.meta, { limit: 2, hasMore: true, nextBefore: 29 });
  assert.deepEqual(calls[1].params, [10, 2, 2, "31", "31", 3]);
});

test("conversation search is participant-scoped and escapes wildcard characters", async () => {
  let call;
  db.execute = async (sql, params) => {
    call = { sql, params };
    return [[], []];
  };
  const result = await messaging.listConversations(9, {
    page: 2,
    limit: 10,
    search: "  A_%! B  ",
  });
  assert.deepEqual(result, {
    data: [],
    meta: { page: 2, limit: 10, hasMore: false },
  });
  assert.match(
    call.sql,
    /WHERE \(c\.user_low_id = \? OR c\.user_high_id = \?\)/,
  );
  assert.match(
    call.sql,
    /CONCAT_WS\(' ', u\.first_name, u\.last_name\) LIKE \? ESCAPE '!'/,
  );
  assert.deepEqual(call.params, [
    9,
    9,
    9,
    9,
    9,
    9,
    9,
    "A_%! B",
    "%A!_!%!! B%",
    11,
    10,
  ]);
});

test("public profile returns only permitted fields and excludes banned users", async () => {
  let sql;
  db.execute = async (query) => {
    sql = query;
    return [
      [
        {
          user_id: 2,
          first_name: "A",
          last_name: "B",
          avatar_url: null,
          bio: null,
          email: "secret",
        },
      ],
      [],
    ];
  };
  assert.deepEqual(await getPublicProfileService(2), {
    userId: 2,
    firstName: "A",
    lastName: "B",
    avatarUrl: null,
    bio: "",
  });
  assert.match(sql, /account_status <> 'banned'/);
  assert.doesNotMatch(sql, /email/);
  db.execute = async () => [[], []];
  await assert.rejects(getPublicProfileService(2), NotFoundError);
});
