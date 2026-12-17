import { safeExecute } from "../../../db/config.js";

export const createNotificationService = async (
  {
    recipientId,
    actorId,
    type,
    questionId = null,
    answerId = null,
    commentId = null,
    privateMessageId = null,
  },
  connection = null,
) => {
  if (!recipientId || !actorId || recipientId === actorId) return null;

  const execute = connection
    ? async (sql, params) => (await connection.execute(sql, params))[0]
    : safeExecute;

  if (type === "private_message") {
    if (!privateMessageId || !connection) {
      throw new Error(
        "Private message notifications require a message and transaction",
      );
    }
    try {
      const result = await execute(
        `INSERT INTO notifications (recipient_id, actor_id, type, private_message_id)
         VALUES (?, ?, ?, ?)`,
        [recipientId, actorId, type, privateMessageId],
      );
      return { notificationId: result.insertId };
    } catch (error) {
      // Do not suppress a collision on any other current or future unique key.
      if (
        error?.code !== "ER_DUP_ENTRY" ||
        !/for key ['`](?:[^'`]*\.)?uniq_notifications_private_message['`]/i.test(
          error.sqlMessage || error.message || "",
        )
      ) {
        throw error;
      }
      // A locking read sees the winning transaction even under REPEATABLE READ.
      const [existing] = await execute(
        `SELECT notification_id FROM notifications
         WHERE private_message_id = ? AND recipient_id = ? AND actor_id = ? AND type = ? FOR UPDATE`,
        [privateMessageId, recipientId, actorId, type],
      );
      if (!existing) throw error;
      return { notificationId: existing.notification_id };
    }
  }

  const [existing] = await execute(
    `SELECT notification_id FROM notifications
     WHERE recipient_id = ? AND actor_id = ? AND type = ?
       AND question_id <=> ? AND answer_id <=> ? AND comment_id <=> ?
     LIMIT 1`,
    [recipientId, actorId, type, questionId, answerId, commentId],
  );

  if (existing) return existing;

  const result = await execute(
    `INSERT INTO notifications
       (recipient_id, actor_id, type, question_id, answer_id, comment_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [recipientId, actorId, type, questionId, answerId, commentId],
  );

  return { notificationId: result.insertId };
};

export const listNotificationsService = async (userId) => {
  return safeExecute(
    `SELECT
       n.notification_id,
       n.type,
       n.question_id,
       n.answer_id,
       n.comment_id,
      n.private_message_id,
      pm.conversation_id,
       n.is_read,
       n.created_at,
       u.first_name,
       u.last_name,
       q.question_hash,
       q.title AS question_title
     FROM notifications n
     INNER JOIN users u ON u.user_id = n.actor_id
     LEFT JOIN questions q ON q.question_id = n.question_id
    LEFT JOIN private_messages pm ON pm.message_id = n.private_message_id
     WHERE n.recipient_id = ?
     ORDER BY n.created_at DESC
     LIMIT 100`,
    [userId],
  );
};

export const getUnreadNotificationCountService = async (userId) => {
  const rows = await safeExecute(
    `SELECT COUNT(*) AS unread_count
     FROM notifications
     WHERE recipient_id = ? AND is_read = 0`,
    [userId],
  );

  return { unreadCount: Number(rows[0]?.unread_count || 0) };
};

export const markNotificationReadService = async (notificationId, userId) => {
  await safeExecute(
    `UPDATE notifications SET is_read = 1
     WHERE notification_id = ? AND recipient_id = ?`,
    [notificationId, userId],
  );

  return { notificationId: Number(notificationId), isRead: true };
};

export const markAllNotificationsReadService = async (userId) => {
  await safeExecute(
    `UPDATE notifications SET is_read = 1
     WHERE recipient_id = ? AND is_read = 0`,
    [userId],
  );

  return { unreadCount: 0 };
};
