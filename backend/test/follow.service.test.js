import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { db } from "../db/config.js";
import { BadRequestError, NotFoundError } from "../src/utils/errors/index.js";
import {
  getPersonalizedFeedService,
  setDeveloperFollowService,
  setTagFollowService,
} from "../src/api/follow/follow.service.js";

const originalExecute = db.execute;
afterEach(() => {
  db.execute = originalExecute;
});

test("self-follow is rejected without querying the database", async () => {
  db.execute = async () => {
    throw new Error("unexpected query");
  };
  await assert.rejects(
    setDeveloperFollowService(12, 12, true),
    BadRequestError,
  );
});

test("following a topic is idempotent and scoped to the current user", async () => {
  const calls = [];
  db.execute = async (sql, params) => {
    calls.push({ sql, params });
    return sql.startsWith("SELECT")
      ? [[{ tag_id: 7 }], []]
      : [{ affectedRows: 1 }, []];
  };
  assert.deepEqual(await setTagFollowService(12, 7, true), {
    tagId: 7,
    following: true,
  });
  assert.match(calls[1].sql, /INSERT IGNORE/);
  assert.deepEqual(calls[1].params, [12, 7]);
});

test("following an inactive or nonexistent developer is rejected", async () => {
  db.execute = async () => [[], []];
  await assert.rejects(setDeveloperFollowService(12, 13, true), NotFoundError);
});

test("personalized feed uses matching scoped count, bounded pagination and parameter bindings", async () => {
  const calls = [];
  db.execute = async (sql, params) => {
    calls.push({ sql, params });
    assert.equal((sql.match(/\?/g) || []).length, params.length);
    return sql.includes("COUNT(*) AS total")
      ? [[{ total: 25 }], []]
      : [[{ id: 44 }], []];
  };
  const result = await getPersonalizedFeedService({
    userId: 12,
    page: 2,
    limit: 10,
  });
  assert.deepEqual(calls[0].params, [12, 12]);
  assert.deepEqual(calls[1].params, [12, 12, 12, 10, 10]);
  assert.match(calls[0].sql, /account_status = 'active'/);
  assert.match(calls[1].sql, /q\.moderation_status = 'visible'/);
  assert.equal(result.meta.totalPages, 3);
  assert.equal(result.meta.hasNextPage, true);
});
