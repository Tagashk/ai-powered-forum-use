import assert from "node:assert/strict";
import { test } from "node:test";
import { createNotificationService } from "../src/api/notification/notification.service.js";

const payload = {
  recipientId: 2,
  actorId: 1,
  type: "private_message",
  privateMessageId: 7,
};
const duplicate = (key = "notifications.uniq_notifications_private_message") =>
  Object.assign(new Error(`Duplicate entry '7' for key '${key}'`), {
    code: "ER_DUP_ENTRY",
  });

test("duplicate private message notifications reuse the existing row", async () => {
  const calls = [];
  const connection = {
    execute: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes("INSERT")) throw duplicate();
      return [[{ notification_id: 33 }]];
    },
  };
  assert.deepEqual(await createNotificationService(payload, connection), {
    notificationId: 33,
  });
  assert.match(calls[1].sql, /FOR UPDATE/);
  assert.deepEqual(calls[1].params, [7, 2, 1, "private_message"]);
});

test("unrelated errors and inconsistent duplicate rows are not suppressed", async () => {
  for (const error of [
    duplicate("another_unique_key"),
    Object.assign(new Error("foreign key"), { code: "ER_NO_REFERENCED_ROW_2" }),
  ]) {
    await assert.rejects(
      createNotificationService(payload, {
        execute: async () => {
          throw error;
        },
      }),
      (actual) => actual === error,
    );
  }
  const error = duplicate();
  await assert.rejects(
    createNotificationService(payload, {
      execute: async (sql) => {
        if (sql.includes("INSERT")) throw error;
        return [[]];
      },
    }),
    (actual) => actual === error,
  );
});
