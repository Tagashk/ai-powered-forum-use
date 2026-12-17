import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { randomBytes } from "node:crypto";
import { db } from "../db/config.js";
import { BadRequestError } from "../src/utils/errors/index.js";
import { createTestConnection } from "../test-support/mysql-test-config.js";
import {
  applyReputationEvent,
  getReputationLeaderboardService,
  getUserReputationService,
  runInReputationTransaction,
} from "../src/api/reputation/reputation.service.js";

const originalExecute = db.execute;
const originalGetConnection = db.getConnection;
afterEach(() => {
  db.execute = originalExecute;
  db.getConnection = originalGetConnection;
});

const event = {
  eventKey: "answer_vote:8:12",
  userId: 7,
  actorId: 12,
  sourceType: "answer_vote",
  sourceId: 8,
  points: 5,
  active: true,
};

test("reputation awards are persisted through a unique event key and update badge thresholds", async () => {
  const calls = [];
  const connection = {
    execute: async (sql, params) => {
      calls.push({ sql, params });
      return [[], []];
    },
  };
  await applyReputationEvent(connection, event);
  assert.match(calls[0].sql, /FOR UPDATE/);
  assert.deepEqual(calls[0].params, [7]);
  assert.match(calls[1].sql, /ON DUPLICATE KEY UPDATE/);
  assert.deepEqual(calls[1].params, [
    "answer_vote:8:12",
    7,
    12,
    "answer_vote",
    8,
    5,
    1,
  ]);
  assert.match(calls[2].sql, /INSERT IGNORE INTO user_achievements/);
  assert.match(calls[2].sql, /achievement_definitions/);
});

test("badge, summary, and leaderboard queries use the same fixed eligibility predicate", async () => {
  const writes = [];
  await applyReputationEvent(
    {
      execute: async (sql, params) => {
        writes.push({ sql, params });
        return [[], []];
      },
    },
    event,
  );
  const reads = [];
  db.execute = async (sql, params) => {
    reads.push({ sql, params });
    if (sql.includes("COUNT(*) AS total")) return [[{ total: 0 }], []];
    if (sql.includes("AS acceptedAnswers")) return [[{}], []];
    return [[], []];
  };
  await getUserReputationService(7);
  await getReputationLeaderboardService();

  // Extract the balanced parenthesized predicate, independent of its query position.
  const predicate = (sql) => {
    const start = sql.indexOf("re.is_active = 1 AND (");
    assert.notEqual(start, -1);
    let depth = 0;
    for (let i = sql.indexOf("(", start); i < sql.length; i++) {
      if (sql[i] === "(") depth++;
      if (sql[i] === ")" && --depth === 0) return sql.slice(start, i + 1);
    }
    throw new Error("Unbalanced qualification predicate");
  };
  const badgeQuery = writes[2];
  const summaryQuery = reads[0];
  const leaderboardQuery = reads[3];
  const sql = predicate(badgeQuery.sql);
  assert.equal(predicate(summaryQuery.sql), sql);
  assert.equal(predicate(leaderboardQuery.sql), sql);
  assert.match(sql, /q\.moderation_status = 'visible'/);
  assert.match(sql, /a\.moderation_status = 'visible'/);
  assert.match(sql, /a\.is_accepted = 1/);
  assert.match(sql, /qv\.user_id = re\.actor_id AND qv\.vote = 1/);
  assert.match(sql, /av\.user_id = re\.actor_id AND av\.vote = 1/);
  assert.equal((sql.match(/re\.actor_id IS NOT NULL/g) || []).length, 2);
  assert.match(
    leaderboardQuery.sql,
    /LEFT JOIN reputation_events re ON re\.user_id = u\.user_id AND re\.is_active/,
  );
  assert.deepEqual(badgeQuery.params, [7, 7]);
  assert.deepEqual(summaryQuery.params, [7]);
  assert.deepEqual(leaderboardQuery.params, [20, 0]);
});

test("reputation award input rejects invalid keys and scores", async () => {
  const connection = { execute: async () => [[], []] };
  await assert.rejects(
    applyReputationEvent(connection, { ...event, eventKey: "bad key" }),
    BadRequestError,
  );
  await assert.rejects(
    applyReputationEvent(connection, { ...event, points: -1 }),
    BadRequestError,
  );
});

test("reputation transactions roll back and always release on failure", async () => {
  const calls = [];
  db.getConnection = async () => ({
    beginTransaction: async () => calls.push("begin"),
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
  });
  await assert.rejects(
    runInReputationTransaction(async () => {
      throw new Error("failed write");
    }),
    /failed write/,
  );
  assert.deepEqual(calls, ["begin", "rollback", "release"]);
});

test("leaderboard returns only public identity fields and paginated ranks", async () => {
  let call = 0;
  db.execute = async (sql) => {
    call += 1;
    if (sql.includes("COUNT(*)")) return [[{ total: 25 }], []];
    return [
      [
        {
          userId: 99,
          firstName: "Ada",
          lastName: "Lovelace",
          avatarUrl: null,
          reputation: "12",
        },
      ],
      [],
    ];
  };
  const result = await getReputationLeaderboardService({ page: 2, limit: 10 });
  assert.equal(call, 2);
  assert.deepEqual(result.entries[0], {
    userId: 99,
    firstName: "Ada",
    lastName: "Lovelace",
    avatarUrl: null,
    reputation: 12,
    rank: 11,
  });
  assert.equal(result.meta.totalPages, 3);
});

test(
  "MySQL excludes stale events consistently and preserves earned badges",
  { skip: process.env.REPUTATION_MYSQL_TESTS !== "1" },
  async () => {
    // Isolated, uniquely named real tables are needed to exercise FK cascades.
    // This opt-in test requires CREATE and DROP privileges in the configured database.
    const connection = await createTestConnection();
    const prefix = `reputation_test_${randomBytes(8).toString("hex")}_`;
    const tables = [
      "users",
      "questions",
      "answers",
      "question_votes",
      "answer_votes",
      "reputation_events",
      "achievement_definitions",
      "user_achievements",
    ];
    const names = new RegExp(`\\b(${tables.join("|")})\\b`, "g");
    const rewrite = (sql) =>
      sql.replace(names, (name) => `\`${prefix}${name}\``);
    const execute = (sql, params = []) =>
      connection.execute(rewrite(sql), params);
    const sqlConnection = { execute };
    db.execute = execute;
    try {
      await execute(`CREATE TABLE users (
        user_id INT PRIMARY KEY, first_name VARCHAR(50), last_name VARCHAR(50),
        avatar_url VARCHAR(100), account_status VARCHAR(20), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB`);
      await execute(`CREATE TABLE questions (
        question_id INT PRIMARY KEY, moderation_status VARCHAR(20)
      ) ENGINE=InnoDB`);
      await execute(`CREATE TABLE answers (
        answer_id INT PRIMARY KEY, question_id INT, moderation_status VARCHAR(20), is_accepted TINYINT,
        FOREIGN KEY (question_id) REFERENCES questions(question_id) ON DELETE CASCADE
      ) ENGINE=InnoDB`);
      await execute(`CREATE TABLE question_votes (
        question_id INT, user_id INT, vote TINYINT, PRIMARY KEY (question_id, user_id),
        FOREIGN KEY (question_id) REFERENCES questions(question_id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
      ) ENGINE=InnoDB`);
      await execute(`CREATE TABLE answer_votes (
        answer_id INT, user_id INT, vote TINYINT, PRIMARY KEY (answer_id, user_id),
        FOREIGN KEY (answer_id) REFERENCES answers(answer_id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
      ) ENGINE=InnoDB`);
      await execute(`CREATE TABLE reputation_events (
        event_key VARCHAR(191) PRIMARY KEY, user_id INT, actor_id INT NULL,
        source_type VARCHAR(32), source_id BIGINT UNSIGNED, points SMALLINT, is_active TINYINT,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY (actor_id) REFERENCES users(user_id) ON DELETE SET NULL
      ) ENGINE=InnoDB`);
      await execute(`CREATE TABLE achievement_definitions (
        code VARCHAR(48) PRIMARY KEY, name VARCHAR(100), description VARCHAR(255),
        metric VARCHAR(32), threshold INT UNSIGNED
      ) ENGINE=InnoDB`);
      await execute(`CREATE TABLE user_achievements (
        user_id INT, achievement_code VARCHAR(48), awarded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, achievement_code),
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY (achievement_code) REFERENCES achievement_definitions(code) ON DELETE CASCADE
      ) ENGINE=InnoDB`);
      await execute(
        "INSERT INTO users (user_id, first_name, last_name, account_status) VALUES (1, 'Recipient', 'One', 'active'), (2, 'Voter', 'Two', 'active'), (3, 'Other', 'Three', 'active')",
      );
      await execute("INSERT INTO questions VALUES (101, 'visible')");
      await execute(
        "INSERT INTO answers VALUES (201, 101, 'visible', 1), (202, 101, 'visible', 0)",
      );
      await execute(
        "INSERT INTO question_votes VALUES (101, 2, 1), (101, 3, 1)",
      );
      await execute("INSERT INTO answer_votes VALUES (201, 2, 1), (201, 3, 1)");
      await execute(`INSERT INTO achievement_definitions VALUES
        ('rep', 'Reputation', '', 'reputation', 20),
        ('accepted', 'Accepted', '', 'accepted_answers', 1),
        ('helpful', 'Helpful', '', 'helpful_votes', 2)`);
      // Stale, unsupported, inactive, null-actor and no-longer-accepted events
      // must not award badges, even though their recorded points are large.
      await execute(`INSERT INTO reputation_events
        (event_key, user_id, actor_id, source_type, source_id, points, is_active) VALUES
        ('null_actor', 1, NULL, 'question_vote', 101, 100, 1),
        ('null_answer_actor', 1, NULL, 'answer_vote', 201, 100, 1),
        ('missing_question', 1, 2, 'question_vote', 999, 100, 1),
        ('unaccepted', 1, 2, 'accepted_answer', 202, 100, 1),
        ('unknown', 1, 2, 'other', 101, 100, 1),
        ('inactive', 1, 2, 'answer_vote', 201, 100, 0)`);
      await applyReputationEvent(sqlConnection, {
        eventKey: "missing",
        userId: 1,
        actorId: 2,
        sourceType: "answer_vote",
        sourceId: 999,
        points: 100,
        active: true,
      });
      assert.deepEqual((await getUserReputationService(1)).badges, []);
      const check = async (
        reputation,
        acceptedAnswers,
        helpfulVotes,
        badgeCount,
      ) => {
        const summary = await getUserReputationService(1);
        assert.deepEqual(
          [
            summary.reputation,
            summary.acceptedAnswers,
            summary.helpfulVotes,
            summary.badges.length,
          ],
          [reputation, acceptedAnswers, helpfulVotes, badgeCount],
        );
        const leaderboard = await getReputationLeaderboardService();
        assert.equal(
          leaderboard.entries.find((entry) => entry.userId === 1).reputation,
          reputation,
        );
        assert.equal(leaderboard.entries.length, 3);
      };
      await check(0, 0, 0, 0);
      for (const [sourceType, sourceId, points] of [
        ["accepted_answer", 201, 15],
        ["answer_vote", 201, 5],
        ["question_vote", 101, 2],
      ]) {
        await applyReputationEvent(sqlConnection, {
          eventKey: sourceType,
          userId: 1,
          actorId: 2,
          sourceType,
          sourceId,
          points,
          active: true,
        });
      }
      await check(22, 1, 2, 3);
      await execute(
        "UPDATE questions SET moderation_status = 'hidden' WHERE question_id = 101",
      );
      await check(0, 0, 0, 3);
      await execute(
        "UPDATE questions SET moderation_status = 'deleted' WHERE question_id = 101",
      );
      await check(0, 0, 0, 3);
      await execute(
        "UPDATE questions SET moderation_status = 'visible' WHERE question_id = 101",
      );
      for (const state of ["hidden", "deleted"]) {
        await execute(
          "UPDATE answers SET moderation_status = ? WHERE answer_id = 201",
          [state],
        );
        await check(2, 0, 1, 3);
      }
      await execute(
        "UPDATE answers SET moderation_status = 'visible', is_accepted = 0 WHERE answer_id = 201",
      );
      await check(7, 0, 2, 3);
      await execute("UPDATE answers SET is_accepted = 1 WHERE answer_id = 201");
      await execute(
        "UPDATE answer_votes SET vote = -1 WHERE answer_id = 201 AND user_id = 2",
      );
      await check(17, 1, 1, 3); // Another actor's positive vote is not a match.
      await execute(
        "UPDATE question_votes SET vote = -1 WHERE question_id = 101 AND user_id = 2",
      );
      await check(15, 1, 0, 3);
      await execute(
        "DELETE FROM question_votes WHERE question_id = 101 AND user_id = 2",
      );
      await check(15, 1, 0, 3);
      await execute(
        "UPDATE answer_votes SET vote = 1 WHERE answer_id = 201 AND user_id = 2",
      );
      await execute("INSERT INTO question_votes VALUES (101, 2, 1)");
      await check(22, 1, 2, 3);
      await execute("DELETE FROM users WHERE user_id = 2");
      // FK cascade removes votes and SET NULL retains the active event rows.
      const [[remaining]] = await execute(
        "SELECT COUNT(*) AS count FROM reputation_events WHERE actor_id IS NULL AND event_key IN ('answer_vote', 'question_vote') AND is_active = 1",
      );
      assert.equal(remaining.count, 2);
      const summary = await getUserReputationService(1);
      assert.deepEqual(
        [
          summary.reputation,
          summary.acceptedAnswers,
          summary.helpfulVotes,
          summary.badges.length,
        ],
        [15, 1, 0, 3],
      );
      assert.equal(
        (await getReputationLeaderboardService()).entries.find(
          (entry) => entry.userId === 1,
        ).reputation,
        15,
      );
      await applyReputationEvent(sqlConnection, {
        eventKey: "question_vote_other",
        userId: 1,
        actorId: 3,
        sourceType: "question_vote",
        sourceId: 101,
        points: 2,
        active: true,
      });
      await execute("DELETE FROM answers WHERE answer_id = 201");
      assert.equal((await getUserReputationService(1)).reputation, 2);
      await execute("DELETE FROM questions WHERE question_id = 101");
      const finalSummary = await getUserReputationService(1);
      assert.equal(finalSummary.reputation, 0);
      assert.equal(finalSummary.badges.length, 3);
      assert.equal(
        (await getReputationLeaderboardService()).entries.find(
          (entry) => entry.userId === 1,
        ).reputation,
        0,
      );
    } finally {
      try {
        for (const table of [...tables].reverse()) {
          await connection.query(`DROP TABLE IF EXISTS \`${prefix}${table}\``);
        }
      } finally {
        connection.destroy();
      }
    }
  },
);
