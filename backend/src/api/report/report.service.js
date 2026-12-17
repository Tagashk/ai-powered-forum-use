import { safeExecute } from "../../../db/config.js";
import { BadRequestError, NotFoundError } from "../../utils/errors/index.js";
import { runTransaction } from "../../utils/transaction.js";

const VALID_TARGET_TYPES = ["question", "answer", "user", "private_message"];
const VALID_REASONS = [
  "spam",
  "harassment",
  "inappropriate",
  "incorrect",
  "duplicate",
  "other",
];

const getTargetLookup = (targetType) => {
  if (targetType === "question") {
    return { table: "questions", key: "question_id" };
  }

  if (targetType === "answer") {
    return { table: "answers", key: "answer_id" };
  }

  return { table: "users", key: "user_id" };
};

// Store only the fields needed for review, with common contact details redacted.
const redactContent = (content) =>
  String(content || "")
    .slice(0, 2000)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted email]")
    .replace(/(?<!\w)\+?\d[\d\s().-]{7,}\d(?!\w)/g, "[redacted phone]");

const capturePrivateReport = async ({
  reporterId,
  targetType,
  targetId,
  conversationId,
  reason,
  description,
}) => {
  const parsedConversationId = Number(conversationId);
  if (!Number.isSafeInteger(parsedConversationId) || parsedConversationId < 1) {
    throw new BadRequestError("Invalid conversation ID");
  }
  try {
    return await runTransaction(async (connection) => {
      const [conversations] = await connection.execute(
        `SELECT user_low_id, user_high_id FROM private_conversations
       WHERE conversation_id = ? AND (user_low_id = ? OR user_high_id = ?) LIMIT 1`,
        [parsedConversationId, reporterId, reporterId],
      );
      if (!conversations.length)
        throw new NotFoundError("Conversation not found");
      const conversation = conversations[0];
      const otherId =
        Number(conversation.user_low_id) === Number(reporterId)
          ? Number(conversation.user_high_id)
          : Number(conversation.user_low_id);
      for (const userId of [
        Number(conversation.user_low_id),
        Number(conversation.user_high_id),
      ].sort((a, b) => a - b)) {
        const [users] = await connection.execute(
          "SELECT user_id FROM users WHERE user_id = ? FOR UPDATE",
          [userId],
        );
        if (!users.length)
          throw new NotFoundError("Conversation participant not found");
      }
      const [locked] = await connection.execute(
        `SELECT user_low_id, user_high_id FROM private_conversations
       WHERE conversation_id = ? AND (user_low_id = ? OR user_high_id = ?) LIMIT 1 FOR UPDATE`,
        [parsedConversationId, reporterId, reporterId],
      );
      if (
        !locked.length ||
        Number(locked[0].user_low_id) !== Number(conversation.user_low_id) ||
        Number(locked[0].user_high_id) !== Number(conversation.user_high_id)
      ) {
        throw new NotFoundError("Conversation not found");
      }
      let messages;
      if (targetType === "user") {
        if (targetId !== otherId)
          throw new BadRequestError("User is not the other participant");
        [messages] = await connection.execute(
          `SELECT message_id, sender_id, content, created_at FROM private_messages
         WHERE conversation_id = ? AND deleted_at IS NULL
         ORDER BY created_at DESC, message_id DESC LIMIT 10 FOR UPDATE`,
          [parsedConversationId],
        );
        messages.reverse();
      } else {
        const [anchors] = await connection.execute(
          `SELECT message_id, sender_id, content, created_at FROM private_messages
         WHERE conversation_id = ? AND message_id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE`,
          [parsedConversationId, targetId],
        );
        if (!anchors.length)
          throw new NotFoundError("Reported message not found");
        const anchor = anchors[0];
        if (Number(anchor.sender_id) === Number(reporterId)) {
          throw new BadRequestError("You cannot report your own message");
        }
        if (Number(anchor.sender_id) !== otherId) {
          throw new NotFoundError("Reported message not found");
        }
        const [before] = await connection.execute(
          `SELECT message_id, sender_id, content, created_at FROM private_messages
         WHERE conversation_id = ? AND deleted_at IS NULL
           AND (created_at < ? OR (created_at = ? AND message_id < ?))
         ORDER BY created_at DESC, message_id DESC LIMIT 5 FOR UPDATE`,
          [
            parsedConversationId,
            anchor.created_at,
            anchor.created_at,
            targetId,
          ],
        );
        const [after] = await connection.execute(
          `SELECT message_id, sender_id, content, created_at FROM private_messages
         WHERE conversation_id = ? AND deleted_at IS NULL
           AND (created_at > ? OR (created_at = ? AND message_id > ?))
         ORDER BY created_at ASC, message_id ASC LIMIT 5 FOR UPDATE`,
          [
            parsedConversationId,
            anchor.created_at,
            anchor.created_at,
            targetId,
          ],
        );
        messages = [...before.reverse(), anchor, ...after];
      }
      const [result] = await connection.execute(
        `INSERT INTO reports (reporter_id, target_type, target_id, reason, description, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
        [reporterId, targetType, targetId, reason, description],
      );
      const context = {
        messages: messages.map((message) => ({
          messageId: message.message_id,
          senderId: message.sender_id,
          content: redactContent(message.content),
          createdAt: message.created_at,
        })),
      };
      await connection.execute(
        `INSERT INTO private_message_report_evidence (report_id, conversation_id, message_id, context_json)
       VALUES (?, ?, ?, ?)`,
        [
          result.insertId,
          parsedConversationId,
          targetType === "private_message" ? targetId : null,
          JSON.stringify(context),
        ],
      );
      return {
        reportId: result.insertId,
        targetType,
        targetId,
        reason,
        description,
        status: "pending",
      };
    });
  } catch (error) {
    if (error?.code === "ER_DUP_ENTRY")
      throw new BadRequestError("You already reported this content");
    throw error;
  }
};

export const createReportService = async ({
  reporterId,
  targetType,
  targetId,
  reason,
  description,
  conversationId,
}) => {
  const normalizedTargetId = Number(targetId);

  if (!VALID_TARGET_TYPES.includes(targetType)) {
    throw new BadRequestError("Invalid report target type");
  }

  if (!Number.isSafeInteger(normalizedTargetId) || normalizedTargetId < 1) {
    throw new BadRequestError("Invalid report target ID");
  }

  if (!VALID_REASONS.includes(reason)) {
    throw new BadRequestError("Invalid report reason");
  }

  if (targetType === "user" && Number(reporterId) === normalizedTargetId) {
    throw new BadRequestError("You cannot report yourself");
  }

  if (targetType === "private_message" || conversationId !== undefined) {
    if (!["user", "private_message"].includes(targetType)) {
      throw new BadRequestError(
        "Conversation ID is only valid for private reports",
      );
    }
    return capturePrivateReport({
      reporterId,
      targetType,
      targetId: normalizedTargetId,
      conversationId,
      reason,
      description: String(description || "")
        .trim()
        .slice(0, 1000),
    });
  }

  const { table: targetTable, key: targetKey } = getTargetLookup(targetType);

  const targetRows = await safeExecute(
    `SELECT ${targetKey} FROM ${targetTable} WHERE ${targetKey} = ? LIMIT 1`,
    [normalizedTargetId],
  );

  if (targetRows.length === 0) {
    throw new NotFoundError("Reported content not found");
  }

  try {
    const result = await safeExecute(
      `INSERT INTO reports
        (reporter_id, target_type, target_id, reason, description, status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
      [
        reporterId,
        targetType,
        normalizedTargetId,
        reason,
        String(description || "")
          .trim()
          .slice(0, 1000),
      ],
    );

    return {
      reportId: result.insertId,
      targetType,
      targetId: normalizedTargetId,
      reason,
      description: String(description || "")
        .trim()
        .slice(0, 1000),
      status: "pending",
    };
  } catch (error) {
    if (error?.code === "ER_DUP_ENTRY") {
      throw new BadRequestError("You already reported this content");
    }
    throw error;
  }
};

export const listMyReportsService = async (reporterId) => {
  return safeExecute(
    `SELECT
       report_id,
       target_type,
       target_id,
       reason,
       description,
       status,
       resolution_action,
       resolution_note,
       created_at,
       resolved_at
     FROM reports
     WHERE reporter_id = ?
     ORDER BY created_at DESC`,
    [Number(reporterId)],
  );
};
