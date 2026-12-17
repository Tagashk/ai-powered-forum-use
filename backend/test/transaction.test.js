import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { db } from "../db/config.js";
import { runTransaction } from "../src/utils/transaction.js";

const originalGetConnection = db.getConnection;
afterEach(() => {
  db.getConnection = originalGetConnection;
});
const lockError = () =>
  Object.assign(new Error("lock failure"), { code: "ER_LOCK_DEADLOCK" });

test("retries rolled-back lock failures at most three times", async () => {
  let attempts = 0,
    rollbacks = 0,
    releases = 0;
  db.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {
      rollbacks++;
    },
    release: () => {
      releases++;
    },
  });
  assert.equal(
    await runTransaction(async () => {
      if (++attempts < 3) throw lockError();
      return 42;
    }),
    42,
  );
  assert.deepEqual([attempts, rollbacks, releases], [3, 2, 3]);
  attempts = 0;
  await assert.rejects(
    runTransaction(async () => {
      attempts++;
      throw lockError();
    }),
    /lock failure/,
  );
  assert.equal(attempts, 3);
});

test("does not retry uncertain commits or failed rollbacks", async () => {
  let connections = 0,
    destroyed = 0;
  db.getConnection = async () => {
    connections++;
    return {
      beginTransaction: async () => {},
      commit: async () => {
        throw lockError();
      },
      rollback: async () => {},
      release: () => {},
    };
  };
  await assert.rejects(
    runTransaction(async () => 1),
    /lock failure/,
  );
  assert.equal(connections, 1);
  db.getConnection = async () => {
    connections++;
    return {
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {
        throw new Error("rollback failed");
      },
      destroy: () => {
        destroyed++;
      },
      release: () => {},
    };
  };
  await assert.rejects(
    runTransaction(async () => {
      throw lockError();
    }),
    AggregateError,
  );
  assert.equal(connections, 2);
  assert.equal(destroyed, 1);
});
