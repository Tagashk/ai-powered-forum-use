import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import mysql from "mysql2/promise";
import { db } from "../db/config.js";
import * as messaging from "../src/api/messaging/messaging.service.js";
import { createReportService } from "../src/api/report/report.service.js";
import { createNotificationService } from "../src/api/notification/notification.service.js";
import { BadRequestError, NotFoundError } from "../src/utils/errors/index.js";
import { mysqlTestOptions } from "../test-support/mysql-test-config.js";

const tables = [
  "users",
  "reports",
  "notifications",
  "private_conversations",
  "private_messages",
  "blocked_users",
  "private_message_report_evidence",
];
const migrationTables = tables.slice(3);
// notifications gains a foreign key to private_messages in migration 010.
const dropOrder = [
  "private_message_report_evidence",
  "notifications",
  "blocked_users",
  "private_messages",
  "private_conversations",
  "reports",
  "users",
];

const sqlTokens = (sql) => {
  if (typeof sql !== "string") throw new Error("Expected SQL text");
  return (
    sql.match(
      /--[^\r\n]*|#[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|''|[^'\\])*'|"(?:\\[\s\S]|""|[^"\\])*"|`(?:``|[^`])*`|@@?[a-zA-Z0-9_$.]+|[a-zA-Z_][a-zA-Z0-9_$]*|\s+|[\s\S]/g,
    ) || []
  );
};
const isTrivia = (token) => /^\s|^--|^#|^\/\*/.test(token);

// Split only at actual statement separators, not semicolons in strings/comments.
const splitStatements = (sql) => {
  const statements = [];
  let current = [];
  for (const token of sqlTokens(sql)) {
    if (token === ";") {
      if (current.some((part) => !isTrivia(part)))
        statements.push(current.join(""));
      current = [];
    } else current.push(token);
  }
  if (current.some((part) => !isTrivia(part)))
    statements.push(current.join(""));
  return statements;
};

const makeSqlRewriter = (prefix) => {
  if (!/^mt_[0-9a-f]{24}_$/.test(prefix)) throw new Error("Unsafe test prefix");
  const identifier = (name) => {
    if (!/^[a-z][a-z0-9_]*$/.test(name))
      throw new Error("Unsafe SQL identifier");
    const result = `${prefix}${name}`;
    if (result.length > 64)
      throw new Error("SQL identifier exceeds MySQL limit");
    return result;
  };
  const tableName = (name) => {
    if (!tables.includes(name)) throw new Error(`Unexpected table: ${name}`);
    return identifier(name);
  };
  const rewrite = (sql, { migration = false } = {}) => {
    const parts = sqlTokens(sql);
    const significant = parts
      .map((part, index) => ({ part, index }))
      .filter(({ part }) => !isTrivia(part));
    const word = (i) => significant[i]?.part.toUpperCase();
    const replaceIdentifier = (i, transform) => {
      const item = significant[i];
      if (!item) throw new Error("Missing SQL identifier");
      const quoted = /^`[a-z][a-z0-9_]*`$/.test(item.part);
      const name = quoted ? item.part.slice(1, -1) : item.part;
      const replacement = transform(name);
      parts[item.index] = quoted ? `\`${replacement}\`` : replacement;
    };
    for (let i = 0; i < significant.length; i++) {
      const item = significant[i];
      const current = word(i);
      const previous = word(i - 1);
      const next = significant[i + 1]?.part;

      // Migration 010 constructs SQL in quoted fragments; rewrite identifiers
      // inside those fragments too, without touching ordinary data literals.
      if (
        migration &&
        item.part.startsWith("'") &&
        /\b(?:ALTER\s+TABLE|REFERENCES|CONSTRAINT)\b/i.test(item.part)
      ) {
        parts[item.index] = item.part.replace(
          /\b(ALTER\s+TABLE|REFERENCES|CONSTRAINT)\s+`([a-z][a-z0-9_]*)`/gi,
          (match, keyword, name) =>
            `${keyword} \`${keyword.toUpperCase() === "CONSTRAINT" ? identifier(name) : tableName(name)}\``,
        );
      }
      // The dynamic ALTER selects its target through information_schema.
      if (migration && current === "TABLE_NAME" && word(i + 1) === "=") {
        const value = significant[i + 2];
        if (!value || !/^'[a-z][a-z0-9_]*'$/.test(value.part))
          throw new Error("Unexpected TABLE_NAME comparison");
        parts[value.index] = `'${tableName(value.part.slice(1, -1))}'`;
      }
      if (current === "CONSTRAINT") {
        replaceIdentifier(i + 1, identifier);
      }
      const tablePosition =
        current === "FROM" ||
        current === "JOIN" ||
        current === "INTO" ||
        current === "REFERENCES" ||
        (current === "UPDATE" && i === 0) ||
        (current === "TABLE" && ["CREATE", "ALTER", "DROP"].includes(previous));
      if (!tablePosition || next?.startsWith("@")) continue;
      if (
        migration &&
        current === "FROM" &&
        next?.toLowerCase() === "information_schema" &&
        significant[i + 2]?.part === "." &&
        word(i + 3) === "COLUMNS"
      )
        continue;
      replaceIdentifier(i + 1, tableName);
    }
    return parts.join("");
  };
  return { rewrite, tableName };
};

// Only an explicit opt-in runs this against the configured MySQL 8.0.16+ DB.
// It requires CREATE, ALTER and DROP TABLE privileges, not CREATE DATABASE.
test(
  "private messaging works transactionally using isolated MySQL tables",
  { skip: process.env.MESSAGING_MYSQL_TESTS !== "1", timeout: 120_000 },
  async () => {
    const prefix = `mt_${randomBytes(12).toString("hex")}_`;
    const { rewrite, tableName } = makeSqlRewriter(prefix);
    // Validate all names before creating anything; no collision is reused.
    for (const table of tables) tableName(table);
    const connectionOptions = mysqlTestOptions();
    const originalExecute = db.execute;
    const originalGetConnection = db.getConnection;
    let isolated;
    const created = new Set();

    try {
      const migration = await readFile(
        new URL("../db/migrations/010_private_messaging.sql", import.meta.url),
        "utf8",
      );
      // The rewriter below is deliberately scoped to this reviewed migration.
      // Fail closed if its SQL changes rather than risking unprefixed DDL.
      const migrationHash = createHash("sha256")
        .update(migration.replace(/\r\n/g, "\n"))
        .digest("hex");
      assert.equal(
        migrationHash,
        "46fa3dd61fc446b2ffc4931c4b8f9488d4293d7e6a424417e9ea32d1033205be",
        "Migration 010 changed; review its SQL and the rewriter before updating the fingerprint",
      );
      const migrationStatements = splitStatements(migration);
      const migrationCreates = migrationStatements.flatMap((statement) => {
        const tokens = sqlTokens(statement).filter((part) => !isTrivia(part));
        if (
          tokens[0]?.toUpperCase() !== "CREATE" ||
          tokens[1]?.toUpperCase() !== "TABLE"
        )
          return [];
        return [tokens[2]];
      });
      assert.deepEqual(
        migrationCreates,
        migrationTables,
        "Unexpected migration table definitions",
      );
      // Preflight the complete migration, including dynamic SQL, before DDL.
      const rewrittenMigration = migrationStatements.map((statement) =>
        rewrite(statement, { migration: true }),
      );
      isolated = mysql.createPool({
        ...connectionOptions,
        connectionLimit: 12,
      });

      // Minimal pre-010 legacy tables; all other messaging tables come from 010.
      const setup = await isolated.getConnection();
      try {
        const legacyStatements = splitStatements(`
          CREATE TABLE users (
            user_id INT PRIMARY KEY,
            first_name VARCHAR(50) NOT NULL,
            last_name VARCHAR(50) NOT NULL,
            avatar_url VARCHAR(2048) NULL,
            account_status ENUM('active', 'suspended', 'banned') NOT NULL DEFAULT 'active'
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
          CREATE TABLE reports (
            report_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            reporter_id INT NOT NULL,
            target_type ENUM('question', 'answer', 'user') NOT NULL,
            target_id INT NOT NULL,
            reason ENUM('spam', 'harassment', 'inappropriate', 'incorrect', 'duplicate', 'other') NOT NULL,
            description TEXT NULL,
            status ENUM('pending', 'resolved', 'dismissed') NOT NULL DEFAULT 'pending',
            FOREIGN KEY (reporter_id) REFERENCES users(user_id) ON DELETE CASCADE,
            UNIQUE KEY uniq_reporter_target (reporter_id, target_type, target_id)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
          CREATE TABLE notifications (
            notification_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            recipient_id INT NOT NULL,
            actor_id INT NOT NULL,
            type ENUM('answer', 'comment', 'vote', 'accepted') NOT NULL,
            is_read TINYINT(1) NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (recipient_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (actor_id) REFERENCES users(user_id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        for (const [index, statement] of legacyStatements.entries()) {
          await setup.query(rewrite(statement));
          created.add(tables[index]);
        }
        // A single session is essential for the migration's PREPARE and
        // session variables. Record each CREATE only after it succeeds.
        for (const [index, statement] of migrationStatements.entries()) {
          await setup.query(rewrittenMigration[index]);
          const tokens = sqlTokens(statement).filter((part) => !isTrivia(part));
          if (
            tokens[0]?.toUpperCase() === "CREATE" &&
            tokens[1]?.toUpperCase() === "TABLE"
          ) {
            created.add(tokens[2]);
          }
        }
      } finally {
        setup.release();
      }

      // Bind all other connection methods to the real connection, while both
      // pool and transaction query paths rewrite SQL before execution.
      const wrapConnection = (connection) =>
        new Proxy(connection, {
          get(target, property) {
            const value = Reflect.get(target, property, target);
            if (property === "execute" || property === "query") {
              return (sql, ...args) =>
                value.call(target, rewrite(sql), ...args);
            }
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      db.execute = (sql, ...args) => isolated.execute(rewrite(sql), ...args);
      db.getConnection = async () =>
        wrapConnection(await isolated.getConnection());
      const execute = async (sql, params = []) =>
        (await isolated.execute(rewrite(sql), params))[0];
      await execute(`INSERT INTO users (user_id, first_name, last_name) VALUES
        (1, 'Alice', 'One'), (2, 'B_%!', 'Smith'), (3, 'Bxyz', 'Three'),
        (4, 'Outsider', 'Four'), (5, 'Failure', 'Five')`);

      // Simultaneous reversed requests must converge on one unordered pair.
      // Wait for every operation even if one fails, before closing the pool.
      const attempts = await Promise.allSettled(
        Array.from({ length: 12 }, (_, i) =>
          messaging.createConversation(i % 2 ? 2 : 1, i % 2 ? 1 : 2),
        ),
      );
      const failures = attempts.filter(
        (attempt) => attempt.status === "rejected",
      );
      assert.equal(failures.length, 0, "all concurrent creations must succeed");
      const conversationId = attempts[0].value.conversationId;
      assert.ok(
        attempts.every(
          (attempt) => attempt.value.conversationId === conversationId,
        ),
      );
      assert.deepEqual(
        await execute(
          "SELECT user_low_id, user_high_id FROM private_conversations",
        ),
        [{ user_low_id: 1, user_high_id: 2 }],
      );

      // Verify a committed message and its recipient notification together.
      const first = await messaging.sendMessage(
        1,
        conversationId,
        "Contact jane@example.com",
      );
      const second = await messaging.sendMessage(1, conversationId, "second");
      const third = await messaging.sendMessage(2, conversationId, "reply");
      const notifications = await execute(
        "SELECT recipient_id, actor_id, type, private_message_id, is_read FROM notifications ORDER BY notification_id",
      );
      assert.deepEqual(notifications, [
        {
          recipient_id: 2,
          actor_id: 1,
          type: "private_message",
          private_message_id: first.messageId,
          is_read: 0,
        },
        {
          recipient_id: 2,
          actor_id: 1,
          type: "private_message",
          private_message_id: second.messageId,
          is_read: 0,
        },
        {
          recipient_id: 1,
          actor_id: 2,
          type: "private_message",
          private_message_id: third.messageId,
          is_read: 0,
        },
      ]);
      assert.deepEqual(await messaging.unreadCount(2), { unreadCount: 2 });
      assert.deepEqual(await messaging.unreadCount(1), { unreadCount: 1 });
      assert.equal(
        (await messaging.getConversation(2, conversationId)).unreadCount,
        2,
      );

      // Exclusive message cursor, chronological presentation and terminal page.
      const newest = await messaging.listMessages(1, conversationId, {
        before: null,
        limit: 2,
      });
      assert.deepEqual(
        newest.data.map((message) => message.messageId),
        [second.messageId, third.messageId],
      );
      assert.deepEqual(newest.meta, {
        limit: 2,
        hasMore: true,
        nextBefore: second.messageId,
      });
      const older = await messaging.listMessages(1, conversationId, {
        before: newest.meta.nextBefore,
        limit: 2,
      });
      assert.deepEqual(
        older.data.map((message) => message.messageId),
        [first.messageId],
      );
      assert.deepEqual(older.meta, {
        limit: 2,
        hasMore: false,
        nextBefore: null,
      });

      await messaging.markRead(2, conversationId);
      await messaging.markRead(2, conversationId); // idempotent
      assert.deepEqual(await messaging.unreadCount(2), { unreadCount: 0 });
      assert.deepEqual(await messaging.unreadCount(1), { unreadCount: 1 });
      const readState = await execute(`SELECT m.message_id, m.read_at, n.is_read
        FROM private_messages m JOIN notifications n ON n.private_message_id = m.message_id
        ORDER BY m.message_id`);
      assert.ok(readState[0].read_at && readState[1].read_at);
      assert.equal(readState[2].read_at, null);
      assert.deepEqual(
        readState.map((row) => row.is_read),
        [1, 1, 0],
      );
      await messaging.markRead(1, conversationId);
      assert.deepEqual(await messaging.unreadCount(1), { unreadCount: 0 });

      // Nonparticipants cannot inspect or mutate either messages or reports.
      const report = {
        reporterId: 2,
        targetType: "private_message",
        targetId: first.messageId,
        conversationId,
        reason: "harassment",
      };
      for (const operation of [
        () => messaging.getConversation(4, conversationId),
        () =>
          messaging.listMessages(4, conversationId, { before: null, limit: 2 }),
        () => messaging.sendMessage(4, conversationId, "unauthorized"),
        () => messaging.markRead(4, conversationId),
        () => messaging.changeMessage(4, first.messageId, "unauthorized"),
        () => createReportService({ ...report, reporterId: 4 }),
      ])
        await assert.rejects(operation(), NotFoundError);
      await assert.rejects(
        messaging.changeMessage(2, first.messageId, "not the sender"),
        NotFoundError,
      );
      await assert.rejects(
        createReportService({ ...report, reporterId: 1 }),
        BadRequestError,
      );

      // Block enforcement applies in both directions, including creation.
      for (const [blocker, blocked] of [
        [1, 2],
        [2, 1],
      ]) {
        await messaging.setBlock(blocker, blocked, true);
        assert.equal(
          (await messaging.getConversation(blocker, conversationId))
            .blockedByMe,
          true,
        );
        for (const sender of [1, 2]) {
          await assert.rejects(
            messaging.sendMessage(sender, conversationId, "blocked"),
            BadRequestError,
          );
          await assert.rejects(
            messaging.createConversation(sender, sender === 1 ? 2 : 1),
            BadRequestError,
          );
        }
        await messaging.setBlock(blocker, blocked, false);
      }
      assert.equal(
        (await execute("SELECT COUNT(*) AS count FROM private_messages"))[0]
          .count,
        3,
      );
      assert.equal(
        (await execute("SELECT COUNT(*) AS count FROM notifications"))[0].count,
        3,
      );

      // Search treats LIKE metacharacters literally and never exposes other pairs.
      await messaging.createConversation(1, 3);
      await messaging.createConversation(3, 4);
      const search = await messaging.listConversations(1, {
        page: 1,
        limit: 10,
        search: "_%!",
      });
      assert.deepEqual(
        search.data.map((item) => item.otherUser.userId),
        [2],
      );
      assert.deepEqual(
        (
          await messaging.listConversations(1, {
            page: 1,
            limit: 10,
            search: "Outsider",
          })
        ).data,
        [],
      );
      const page1 = await messaging.listConversations(1, { page: 1, limit: 1 });
      const page2 = await messaging.listConversations(1, { page: 2, limit: 1 });
      assert.deepEqual(page1.meta, { page: 1, limit: 1, hasMore: true });
      assert.deepEqual(page2.meta, { page: 2, limit: 1, hasMore: false });
      assert.deepEqual(
        [page1.data[0].otherUser.userId, page2.data[0].otherUser.userId].sort(),
        [2, 3],
      );

      // Force a real notification constraint failure after message insertion.
      // The service must roll back both the message and conversation update.
      const failingConversation = (await messaging.createConversation(1, 5))
        .conversationId;
      await execute(
        "UPDATE private_conversations SET updated_at = '2000-01-01 00:00:00' WHERE conversation_id = ?",
        [failingConversation],
      );
      await execute(
        "ALTER TABLE notifications ADD CONSTRAINT chk_test_notification_failure CHECK (actor_id <> 5)",
      );
      await assert.rejects(
        messaging.sendMessage(5, failingConversation, "must roll back"),
      );
      assert.equal(
        (
          await execute(
            "SELECT COUNT(*) AS count FROM private_messages WHERE conversation_id = ?",
            [failingConversation],
          )
        )[0].count,
        0,
      );
      assert.equal(
        (
          await execute(
            "SELECT COUNT(*) AS count FROM notifications WHERE actor_id = 5",
          )
        )[0].count,
        0,
      );
      const [unchanged] = await execute(
        "SELECT YEAR(updated_at) AS year FROM private_conversations WHERE conversation_id = ?",
        [failingConversation],
      );
      assert.equal(unchanged.year, 2000);

      // Evidence is scoped, redacted, and remains a snapshot after deletion.
      const result = await createReportService(report);
      const [saved] = await execute(
        "SELECT conversation_id, message_id, context_json FROM private_message_report_evidence WHERE report_id = ?",
        [result.reportId],
      );
      assert.equal(saved.conversation_id, conversationId);
      assert.equal(saved.message_id, first.messageId);
      const context =
        typeof saved.context_json === "string"
          ? JSON.parse(saved.context_json)
          : saved.context_json;
      assert.deepEqual(
        context.messages.map((message) => message.messageId),
        [first.messageId, second.messageId, third.messageId],
      );
      assert.equal(context.messages[0].content, "Contact [redacted email]");
      await messaging.changeMessage(1, first.messageId, null, true);
      const [afterDelete] = await execute(
        "SELECT context_json FROM private_message_report_evidence WHERE report_id = ?",
        [result.reportId],
      );
      const preserved =
        typeof afterDelete.context_json === "string"
          ? JSON.parse(afterDelete.context_json)
          : afterDelete.context_json;
      assert.deepEqual(preserved, context);

      // Exercise competing report, send, edit and read transactions on one pair.
      const target = await messaging.sendMessage(
        1,
        conversationId,
        "concurrent report target",
      );
      const parallel = await Promise.allSettled([
        createReportService({ ...report, targetId: target.messageId }),
        messaging.sendMessage(1, conversationId, "concurrent send"),
        messaging.changeMessage(1, target.messageId, "edited during report"),
        messaging.markRead(2, conversationId),
      ]);
      assert.deepEqual(
        parallel.filter((item) => item.status === "rejected"),
        [],
      );
      const reportId = parallel[0].value.reportId;
      assert.equal(
        (
          await execute(
            "SELECT COUNT(*) AS count FROM private_message_report_evidence WHERE report_id = ?",
            [reportId],
          )
        )[0].count,
        1,
      );

      // Two independent transactions race to create the same notification.
      const inserted = await execute(
        "INSERT INTO private_messages (conversation_id, sender_id, content) VALUES (?, ?, ?)",
        [conversationId, 1, "duplicate notification test"],
      );
      const notificationPayload = {
        recipientId: 2,
        actorId: 1,
        type: "private_message",
        privateMessageId: inserted.insertId,
      };
      const createNotification = async () => {
        const connection = await db.getConnection();
        try {
          await connection.beginTransaction();
          const value = await createNotificationService(
            notificationPayload,
            connection,
          );
          await connection.commit();
          return value;
        } catch (error) {
          await connection.rollback();
          throw error;
        } finally {
          connection.release();
        }
      };
      const duplicateAttempts = await Promise.allSettled([
        createNotification(),
        createNotification(),
      ]);
      assert.deepEqual(
        duplicateAttempts.filter((item) => item.status === "rejected"),
        [],
      );
      assert.equal(
        duplicateAttempts[0].value.notificationId,
        duplicateAttempts[1].value.notificationId,
      );
      assert.equal(
        (
          await execute(
            "SELECT COUNT(*) AS count FROM notifications WHERE private_message_id = ?",
            [inserted.insertId],
          )
        )[0].count,
        1,
      );
    } finally {
      db.execute = originalExecute;
      db.getConnection = originalGetConnection;
      try {
        if (isolated && created.size) {
          const cleanupErrors = [];
          for (const table of dropOrder) {
            if (!created.has(table)) continue;
            const name = tableName(table);
            if (name !== `${prefix}${table}` || !name.startsWith(prefix)) {
              cleanupErrors.push(
                new Error("Refusing unsafe cleanup identifier"),
              );
              continue;
            }
            try {
              await isolated.query(`DROP TABLE \`${name}\``);
              created.delete(table);
            } catch (error) {
              cleanupErrors.push(error);
            }
          }
          if (cleanupErrors.length)
            throw new AggregateError(
              cleanupErrors,
              "Test table cleanup failed",
            );
        }
      } finally {
        if (isolated) await isolated.end();
      }
    }
  },
);
