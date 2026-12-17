import assert from "node:assert/strict";
import { test } from "node:test";
import { mysqlTestOptions } from "../test-support/mysql-test-config.js";

const safe = {
  TEST_DB_HOST: "127.0.0.1",
  TEST_DB_PORT: "3306",
  TEST_DB_USER: "forum_test",
  TEST_DB_PASS: "test-only-password",
  TEST_DB_NAME: "forum_test",
  DB_USER: "forum_app",
  DB_NAME: "forum",
};

test("MySQL integration configuration fails closed for missing or unsafe settings", () => {
  assert.equal(mysqlTestOptions(safe).database, "forum_test");
  for (const change of [
    { TEST_DB_PASS: "" },
    { TEST_DB_NAME: "forum" },
    { TEST_DB_NAME: "../forum_test" },
    { TEST_DB_NAME: "forum_test", DB_NAME: "forum_test" },
    { TEST_DB_USER: "root" },
    { TEST_DB_USER: "forum_app" },
    { TEST_DB_HOST: "db.production.example" },
    { TEST_DB_PORT: "0" },
  ])
    assert.throws(
      () => mysqlTestOptions({ ...safe, ...change }),
      /TEST_DB|Unsafe/,
    );
});

test("database login key retrieval is allowed only for same-machine hosts", async () => {
  const { databaseOptions, isLoopbackHost } = await import("../db/config.js");

  for (const host of ["localhost", "127.0.0.1", "::1", " LOCALHOST "]) {
    assert.equal(isLoopbackHost(host), true, host);
  }
  for (const host of ["db.example.com", "10.0.0.5", "srv123.hstgr.io", "", undefined]) {
    assert.equal(isLoopbackHost(host), false, String(host));
  }

  assert.equal(
    databaseOptions({ DB_HOST: "127.0.0.1" }).allowPublicKeyRetrieval,
    true,
  );
  assert.equal(
    databaseOptions({ DB_HOST: "db.example.com" }).allowPublicKeyRetrieval,
    false,
  );
  assert.equal(databaseOptions({}).allowPublicKeyRetrieval, true);
  assert.equal(mysqlTestOptions(safe).allowPublicKeyRetrieval, true);
});
