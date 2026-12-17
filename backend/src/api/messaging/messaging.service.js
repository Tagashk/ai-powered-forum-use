import { safeExecute } from "../../../db/config.js";
import { BadRequestError, NotFoundError } from "../../utils/errors/index.js";
import { runTransaction } from "../../utils/transaction.js";
import { createNotificationService } from "../notification/notification.service.js";

const missing = () => new NotFoundError("Conversation or message not found");
const unavailable = () =>
  new BadRequestError("Messaging is unavailable for this user");
const executeOn = (connection) => async (sql, params) =>
  (await connection.execute(sql, params))[0];

const transaction = (operation) =>
  runTransaction((connection) => operation(connection, executeOn(connection)));

// Every operation that changes the relationship or sends a message acquires
// these same row locks, individually and in ascending order, before checking it.
const lockUsers = async (execute, first, second, requireActive = true) => {
  const ids = [Number(first), Number(second)].sort((a, b) => a - b);
  if (ids[0] === ids[1]) throw unavailable();
  for (const id of ids) {
    const [user] = await execute(
      "SELECT user_id, account_status FROM users WHERE user_id = ? FOR UPDATE",
      [id],
    );
    if (!user || (requireActive && user.account_status !== "active"))
      throw unavailable();
  }
  return ids;
};

const assertNotBlocked = async (execute, low, high) => {
  const rows = await execute(
    `SELECT blocker_id FROM blocked_users
    WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1 FOR UPDATE`,
    [low, high, high, low],
  );
  if (rows.length) throw unavailable();
};

const member = async (execute, conversationId, userId, lock = false) => {
  const [conversation] = await execute(
    `SELECT conversation_id, user_low_id, user_high_id FROM private_conversations
     WHERE conversation_id = ? AND (user_low_id = ? OR user_high_id = ?) LIMIT 1${lock ? " FOR UPDATE" : ""}`,
    [conversationId, userId, userId],
  );
  if (!conversation) throw missing();
  return conversation;
};

const lockConversation = async (execute, conversationId, userId, original) => {
  const current = await member(execute, conversationId, userId, true);
  if (
    Number(current.user_low_id) !== Number(original.user_low_id) ||
    Number(current.user_high_id) !== Number(original.user_high_id)
  )
    throw missing();
  return current;
};

const messageDto = (row) => ({
  messageId: row.message_id,
  conversationId: row.conversation_id,
  senderId: row.sender_id,
  content: row.deleted_at ? null : row.content,
  createdAt: row.created_at,
  editedAt: row.edited_at,
  deletedAt: row.deleted_at,
  readAt: row.read_at,
});

const conversationSelect = `SELECT c.conversation_id,
  u.user_id, u.first_name, u.last_name, u.avatar_url, u.account_status,
  m.message_id, m.sender_id, m.content, m.created_at AS message_created_at,
  m.edited_at, m.deleted_at, m.read_at,
  (SELECT COUNT(*) FROM private_messages unread WHERE unread.conversation_id = c.conversation_id
    AND unread.sender_id <> ? AND unread.read_at IS NULL AND unread.deleted_at IS NULL) AS unread_count,
  EXISTS(SELECT 1 FROM blocked_users b WHERE b.blocker_id = ? AND b.blocked_id = u.user_id) AS blocked_by_me,
  EXISTS(SELECT 1 FROM blocked_users b WHERE (b.blocker_id = ? AND b.blocked_id = u.user_id)
    OR (b.blocker_id = u.user_id AND b.blocked_id = ?)) AS blocked
  FROM private_conversations c
  JOIN users u ON u.user_id = CASE WHEN c.user_low_id = ? THEN c.user_high_id ELSE c.user_low_id END
  LEFT JOIN private_messages m ON m.message_id = (SELECT MAX(last_m.message_id) FROM private_messages last_m
    WHERE last_m.conversation_id = c.conversation_id)`;

const conversationDto = (row) => ({
  conversationId: row.conversation_id,
  otherUser: {
    userId: row.user_id,
    firstName: row.first_name,
    lastName: row.last_name,
    avatarUrl: row.avatar_url || null,
  },
  lastMessage:
    row.message_id == null
      ? null
      : messageDto({ ...row, created_at: row.message_created_at }),
  unreadCount: Number(row.unread_count),
  messagingAvailable: !Number(row.blocked) && row.account_status === "active",
  blockedByMe: Boolean(Number(row.blocked_by_me)),
});

const conversationParams = (userId) => [userId, userId, userId, userId, userId];

export const getConversation = async (
  userId,
  conversationId,
  execute = safeExecute,
) => {
  const [row] = await execute(
    `${conversationSelect}
    WHERE c.conversation_id = ? AND (c.user_low_id = ? OR c.user_high_id = ?)`,
    [...conversationParams(userId), conversationId, userId, userId],
  );
  if (!row) throw missing();
  return conversationDto(row);
};

export const createConversation = async (userId, otherId) =>
  transaction(async (connection, execute) => {
    const [low, high] = await lockUsers(execute, userId, otherId);
    await assertNotBlocked(execute, low, high);
    await execute(
      `INSERT INTO private_conversations (user_low_id, user_high_id)
    VALUES (?, ?) ON DUPLICATE KEY UPDATE conversation_id = LAST_INSERT_ID(conversation_id)`,
      [low, high],
    );
    const [row] = await execute(
      "SELECT conversation_id FROM private_conversations WHERE user_low_id = ? AND user_high_id = ?",
      [low, high],
    );
    return getConversation(userId, row.conversation_id, execute);
  });

export const listConversations = async (
  userId,
  { page, limit, search = "" },
) => {
  const term = search.trim();
  const pattern = `%${term.replace(/[!%_]/g, "!$&")}%`;
  const rows = await safeExecute(
    `${conversationSelect}
    WHERE (c.user_low_id = ? OR c.user_high_id = ?)
      AND (? = '' OR CONCAT_WS(' ', u.first_name, u.last_name) LIKE ? ESCAPE '!')
    ORDER BY c.updated_at DESC, c.conversation_id DESC LIMIT ? OFFSET ?`,
    [
      ...conversationParams(userId),
      userId,
      userId,
      term,
      pattern,
      limit + 1,
      (page - 1) * limit,
    ],
  );
  return {
    data: rows.slice(0, limit).map(conversationDto),
    meta: { page, limit, hasMore: rows.length > limit },
  };
};

export const listMessages = async (
  userId,
  conversationId,
  { before, limit },
) => {
  await member(safeExecute, conversationId, userId);
  const rows = await safeExecute(
    `SELECT m.message_id, m.conversation_id, m.sender_id, m.content,
    m.created_at, m.edited_at, m.deleted_at, m.read_at
    FROM private_messages m JOIN private_conversations c ON c.conversation_id = m.conversation_id
    WHERE m.conversation_id = ? AND (c.user_low_id = ? OR c.user_high_id = ?)
      AND (? IS NULL OR m.message_id < ?) ORDER BY m.message_id DESC LIMIT ?`,
    [conversationId, userId, userId, before, before, limit + 1],
  );
  const selected = rows.slice(0, limit);
  return {
    data: selected.reverse().map(messageDto),
    meta: {
      limit,
      hasMore: rows.length > limit,
      nextBefore: rows.length > limit ? selected[0].message_id : null,
    },
  };
};

export const sendMessage = async (userId, conversationId, content) =>
  transaction(async (connection, execute) => {
    const conversation = await member(execute, conversationId, userId);
    const [low, high] = await lockUsers(
      execute,
      conversation.user_low_id,
      conversation.user_high_id,
    );
    await assertNotBlocked(execute, low, high);
    await lockConversation(execute, conversationId, userId, conversation);
    const result = await execute(
      "INSERT INTO private_messages (conversation_id, sender_id, content) VALUES (?, ?, ?)",
      [conversationId, userId, content],
    );
    await execute(
      "UPDATE private_conversations SET updated_at = CURRENT_TIMESTAMP WHERE conversation_id = ?",
      [conversationId],
    );
    const recipientId = Number(userId) === low ? high : low;
    await createNotificationService(
      {
        recipientId,
        actorId: Number(userId),
        type: "private_message",
        privateMessageId: result.insertId,
      },
      connection,
    );
    const [row] = await execute(
      "SELECT message_id, conversation_id, sender_id, content, created_at, edited_at, deleted_at, read_at FROM private_messages WHERE message_id = ?",
      [result.insertId],
    );
    return messageDto(row);
  });

export const markRead = async (userId, conversationId) =>
  transaction(async (connection, execute) => {
    const conversation = await member(execute, conversationId, userId);
    await lockUsers(
      execute,
      conversation.user_low_id,
      conversation.user_high_id,
      false,
    );
    await lockConversation(execute, conversationId, userId, conversation);
    await execute(
      `SELECT message_id FROM private_messages
       WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL AND deleted_at IS NULL
       FOR UPDATE`,
      [conversationId, userId],
    );
    await execute(
      `UPDATE private_messages SET read_at = CURRENT_TIMESTAMP
    WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL AND deleted_at IS NULL`,
      [conversationId, userId],
    );
    await execute(
      `UPDATE notifications n JOIN private_messages m ON m.message_id = n.private_message_id
    SET n.is_read = 1 WHERE n.recipient_id = ? AND n.type = 'private_message'
    AND m.conversation_id = ? AND m.sender_id <> ? AND n.is_read = 0`,
      [userId, conversationId, userId],
    );
    return { conversationId: Number(conversationId), read: true };
  });

export const changeMessage = async (
  userId,
  messageId,
  content,
  remove = false,
) =>
  transaction(async (connection, execute) => {
    const [row] = await execute(
      `SELECT m.conversation_id, c.user_low_id, c.user_high_id FROM private_messages m
    JOIN private_conversations c ON c.conversation_id = m.conversation_id
    WHERE m.message_id = ? AND m.sender_id = ? AND (c.user_low_id = ? OR c.user_high_id = ?)`,
      [messageId, userId, userId, userId],
    );
    if (!row) throw missing();
    await lockUsers(execute, row.user_low_id, row.user_high_id, false);
    await lockConversation(execute, row.conversation_id, userId, row);
    const result = await execute(
      remove
        ? "UPDATE private_messages SET content = NULL, deleted_at = CURRENT_TIMESTAMP WHERE message_id = ? AND sender_id = ? AND conversation_id = ? AND deleted_at IS NULL"
        : "UPDATE private_messages SET content = ?, edited_at = CURRENT_TIMESTAMP WHERE message_id = ? AND sender_id = ? AND conversation_id = ? AND deleted_at IS NULL",
      remove
        ? [messageId, userId, row.conversation_id]
        : [content, messageId, userId, row.conversation_id],
    );
    if (!result.affectedRows) throw missing();
    await execute(
      "UPDATE private_conversations SET updated_at = CURRENT_TIMESTAMP WHERE conversation_id = ?",
      [row.conversation_id],
    );
    if (remove)
      await execute(
        "UPDATE notifications SET is_read = 1 WHERE private_message_id = ? AND type = 'private_message'",
        [messageId],
      );
    const [updated] = await execute(
      "SELECT message_id, conversation_id, sender_id, content, created_at, edited_at, deleted_at, read_at FROM private_messages WHERE message_id = ?",
      [messageId],
    );
    return messageDto(updated);
  });

export const setBlock = async (userId, otherId, block) =>
  transaction(async (connection, execute) => {
    await lockUsers(execute, userId, otherId, block);
    if (block)
      await execute(
        "INSERT IGNORE INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)",
        [userId, otherId],
      );
    else
      await execute(
        "DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?",
        [userId, otherId],
      );
    return { userId: Number(otherId), blocked: block };
  });

export const listBlocked = async (userId, { page, limit }) => {
  const rows = await safeExecute(
    `SELECT u.user_id, u.first_name, u.last_name, u.avatar_url
    FROM blocked_users b JOIN users u ON u.user_id = b.blocked_id
    WHERE b.blocker_id = ? ORDER BY b.created_at DESC, b.blocked_id DESC LIMIT ? OFFSET ?`,
    [userId, limit + 1, (page - 1) * limit],
  );
  return {
    data: rows.slice(0, limit).map((u) => ({
      userId: u.user_id,
      firstName: u.first_name,
      lastName: u.last_name,
      avatarUrl: u.avatar_url || null,
    })),
    meta: { page, limit, hasMore: rows.length > limit },
  };
};

export const unreadCount = async (userId) => {
  const [row] = await safeExecute(
    `SELECT COUNT(*) AS total FROM private_messages m
    JOIN private_conversations c ON c.conversation_id = m.conversation_id
    WHERE (c.user_low_id = ? OR c.user_high_id = ?) AND m.sender_id <> ?
      AND m.read_at IS NULL AND m.deleted_at IS NULL`,
    [userId, userId, userId],
  );
  return { unreadCount: Number(row.total) };
};
