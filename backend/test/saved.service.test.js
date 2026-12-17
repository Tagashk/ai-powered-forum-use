import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { db } from "../db/config.js";
import { BadRequestError, NotFoundError } from "../src/utils/errors/index.js";
import {
  addCollectionItemService,
  createCollectionService,
  saveItemService,
} from "../src/api/saved/saved.service.js";

const originalExecute = db.execute;

afterEach(() => {
  db.execute = originalExecute;
});

test("saving visible content uses an idempotent insert scoped to the current user", async () => {
  const calls = [];
  db.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.startsWith("SELECT")) return [[{ id: 17 }], []];
    return [{ affectedRows: 1 }, []];
  };

  const result = await saveItemService({
    userId: 5,
    targetType: "question",
    targetId: 17,
  });

  assert.deepEqual(result, {
    targetType: "question",
    targetId: 17,
    saved: true,
  });
  assert.match(calls[0].sql, /moderation_status = 'visible'/);
  assert.match(calls[1].sql, /INSERT IGNORE/);
  assert.deepEqual(calls[1].params, [5, 17]);
});

test("saving rejects hidden or missing content before inserting a bookmark", async () => {
  let insertAttempted = false;
  db.execute = async (sql) => {
    if (sql.startsWith("SELECT")) return [[], []];
    insertAttempted = true;
    return [{ affectedRows: 1 }, []];
  };

  await assert.rejects(
    saveItemService({ userId: 5, targetType: "answer", targetId: 17 }),
    NotFoundError,
  );
  assert.equal(insertAttempted, false);
});

test("collection membership verifies ownership before adding a visible item", async () => {
  const calls = [];
  db.execute = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("FROM collections")) return [[{ collection_id: 3 }], []];
    if (sql.startsWith("SELECT")) return [[{ question_id: 17 }], []];
    return [{ affectedRows: 1 }, []];
  };

  await addCollectionItemService({
    userId: 5,
    collectionId: 3,
    targetType: "question",
    targetId: 17,
  });

  assert.match(calls[0].sql, /collection_id = \? AND user_id = \?/);
  assert.deepEqual(calls[0].params, [3, 5]);
  assert.match(calls[2].sql, /INSERT IGNORE/);
});

test("collection creation trims names and rejects duplicate owner/name pairs", async () => {
  let insertParams;
  db.execute = async (_sql, params) => {
    insertParams = params;
    const error = new Error("duplicate key");
    error.code = "ER_DUP_ENTRY";
    throw error;
  };

  await assert.rejects(
    createCollectionService(5, {
      name: "  Reading list  ",
      description: "  Keep  ",
    }),
    BadRequestError,
  );
  assert.deepEqual(insertParams, [5, "Reading list", "Keep"]);
});
