import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../../utils/errors/index.js";
import { safeExecute } from "../../../../db/config.js";

import { queryDocumentService } from "../../rag/service/rag.service.js";
import { generateChatbotReply } from "../chatbot.service.js";

const normalizeHistory = (history) => {
  if (!Array.isArray(history)) {
    return [];
  }

  return history
    .slice(-8)
    .map((item) => ({
      role: item?.role === "assistant" ? "assistant" : "user",
      content: String(item?.content || "").trim(),
    }))
    .filter((item) => item.content.length > 0 && item.content.length <= 2000);
};

const parseBoolean = (value) =>
  value === true || value === "true" || value === "1";

const ensureUserId = (user) => {
  const userId = Number(user?.id);

  if (!Number.isInteger(userId) || userId < 1) {
    throw new BadRequestError("Authenticated user is required");
  }

  return userId;
};

const normalizeSessionId = (sessionId) => {
  if (sessionId === undefined || sessionId === null || sessionId === "") {
    return null;
  }

  const parsed = Number(sessionId);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new BadRequestError("sessionId must be a positive integer");
  }

  return parsed;
};

const ensureSessionOwnership = async (sessionId, userId) => {
  const rows = await safeExecute(
    `SELECT session_id
     FROM chat_sessions
     WHERE session_id = ? AND user_id = ?
     LIMIT 1`,
    [sessionId, userId],
  );

  if (rows.length === 0) {
    throw new NotFoundError("Chat session not found");
  }
};

const createSession = async ({ userId, firstMessage, mode = "general" }) => {
  const title = firstMessage.slice(0, 120);

  const result = await safeExecute(
    `INSERT INTO chat_sessions (user_id, title, mode)
     VALUES (?, ?, ?)`,
    [userId, title, mode],
  );

  return result.insertId;
};

const insertMessage = async ({
  sessionId,
  userId,
  role,
  content,
  modelName,
}) => {
  await safeExecute(
    `INSERT INTO chat_messages
      (session_id, user_id, role, content, model_name)
     VALUES (?, ?, ?, ?, ?)`,
    [sessionId, userId, role, content, modelName || null],
  );
};

const touchSession = async (sessionId) => {
  await safeExecute(
    `UPDATE chat_sessions
     SET updated_at = CURRENT_TIMESTAMP
     WHERE session_id = ?`,
    [sessionId],
  );
};

const isProgrammingRelated = (message, history = []) => {
  const text = [message, ...history.slice(-6).map((item) => item.content)]
    .join(" ")
    .toLowerCase();

  if (!text.trim()) return false;

  const keywords = [
    "javascript",
    "typescript",
    "python",
    "java",
    "c++",
    "c#",
    "csharp",
    "php",
    "ruby",
    "go",
    "golang",
    "rust",
    "swift",
    "kotlin",
    "html",
    "css",
    "sql",
    "mysql",
    "postgres",
    "mongodb",
    "node",
    "nodejs",
    "react",
    "vue",
    "angular",
    "next",
    "express",
    "vite",
    "api",
    "rest",
    "graphql",
    "graphql",
    "docker",
    "kubernetes",
    "linux",
    "bash",
    "shell",
    "git",
    "github",
    "npm",
    "compiler",
    "framework",
    "library",
    "package",
    "algorithm",
    "database",
    "server",
    "client",
    "frontend",
    "backend",
    "bug",
    "error",
    "exception",
    "debug",
    "code",
    "function",
    "method",
    "class",
    "variable",
    "array",
    "object",
    "loop",
    "syntax",
    "runtime",
    "terminal",
    "localhost",
    "port",
    "http",
    "https",
    "jwt",
    "auth",
  ];

  if (keywords.some((keyword) => text.includes(keyword))) return true;

  return /(?:```|\b(?:const|let|var|function|async|await|class|def|public|private|SELECT|INSERT|UPDATE|DELETE|return|import|from)\b)/i.test(
    text,
  );
};

const PROGRAMMING_ONLY_REPLY =
  "I can help only with programming languages, software development, debugging, databases, APIs, frameworks, tools, and computer science topics. Please ask a programming-related question.";

export const generateChatReplyService = async ({
  user,
  sessionId,
  message,
  history,
  documentId,
}) => {
  const userId = ensureUserId(user);

  const normalizedMessage = String(message || "").trim();

  if (!normalizedMessage) {
    throw new BadRequestError("Message is required");
  }

  if (normalizedMessage.length > 2000) {
    throw new BadRequestError("Message must be 2000 characters or less");
  }

  const normalizedHistory = normalizeHistory(history);
  const normalizedSessionId = normalizeSessionId(sessionId);

  if (
    !documentId &&
    !isProgrammingRelated(normalizedMessage, normalizedHistory)
  ) {
    let resolvedSessionId = normalizedSessionId;

    if (resolvedSessionId) {
      await ensureSessionOwnership(resolvedSessionId, userId);
    } else {
      resolvedSessionId = await createSession({
        userId,
        firstMessage: normalizedMessage,
        mode: "general",
      });
    }

    await insertMessage({
      sessionId: resolvedSessionId,
      userId,
      role: "user",
      content: normalizedMessage,
      modelName: null,
    });

    await insertMessage({
      sessionId: resolvedSessionId,
      userId,
      role: "assistant",
      content: PROGRAMMING_ONLY_REPLY,
      modelName: null,
    });

    await touchSession(resolvedSessionId);

    return {
      reply: PROGRAMMING_ONLY_REPLY,
      model: null,
      sessionId: resolvedSessionId,
    };
  }

  let resolvedSessionId = normalizedSessionId;

  if (resolvedSessionId) {
    await ensureSessionOwnership(resolvedSessionId, userId);
  } else {
    resolvedSessionId = await createSession({
      userId,
      firstMessage: normalizedMessage,
      mode: documentId ? "rag" : "forum",
    });
  }

  try {
    let aiResult;

    if (documentId) {
      const ragResult = await queryDocumentService({
        documentId: Number(documentId),
        userId,
        query: normalizedMessage,
        history: normalizedHistory,
      });

      aiResult = {
        reply: ragResult.answer,
        model: ragResult.model,
        grounded: ragResult.grounded,
        sources: ragResult.sources,
      };
    } else {
      aiResult = await generateChatbotReply({
        message: normalizedMessage,
        history: normalizedHistory,
      });
    }

    await insertMessage({
      sessionId: resolvedSessionId,
      userId,
      role: "user",
      content: normalizedMessage,
      modelName: aiResult.model,
    });

    await insertMessage({
      sessionId: resolvedSessionId,
      userId,
      role: "assistant",
      content: aiResult.reply,
      modelName: aiResult.model,
    });

    await touchSession(resolvedSessionId);

    return {
      ...aiResult,
      sessionId: resolvedSessionId,
    };
  } catch (error) {
    const message = String(error?.message || "").toLowerCase();

    if (
      message.includes("503") ||
      message.includes("unavailable") ||
      message.includes("high demand") ||
      message.includes("resource exhausted")
    ) {
      throw new ServiceUnavailableError(
        "The AI model is temporarily busy with high demand. Please wait a moment and try again.",
      );
    }

    console.error("[chat] assistant request failed", error);
    throw new ServiceUnavailableError(
      "Assistant is temporarily unavailable. Please try again later.",
    );
  }
};

export const listChatSessionsService = async ({ user, includeArchived }) => {
  const userId = ensureUserId(user);

  const showArchived = parseBoolean(includeArchived);
  const rows = await safeExecute(
    `SELECT
       session_id,
       title,
       mode,
       is_archived,
       created_at,
       updated_at
     FROM chat_sessions
     WHERE user_id = ?
       AND (? = TRUE OR is_archived = 0)
     ORDER BY updated_at DESC`,
    [userId, showArchived],
  );

  return {
    sessions: rows,
    total: rows.length,
  };
};

export const getChatSessionMessagesService = async ({ user, sessionId }) => {
  const userId = ensureUserId(user);
  const normalizedSessionId = normalizeSessionId(sessionId);

  if (!normalizedSessionId) {
    throw new BadRequestError("sessionId is required");
  }

  await ensureSessionOwnership(normalizedSessionId, userId);

  const rows = await safeExecute(
    `SELECT
       message_id,
       role,
       content,
       model_name,
       created_at
     FROM chat_messages
     WHERE session_id = ?
     ORDER BY created_at ASC, message_id ASC`,
    [normalizedSessionId],
  );

  return {
    sessionId: normalizedSessionId,
    messages: rows,
    total: rows.length,
  };
};

export const updateChatSessionService = async ({
  user,
  sessionId,
  title,
  isArchived,
}) => {
  const userId = ensureUserId(user);
  const normalizedSessionId = normalizeSessionId(sessionId);

  if (!normalizedSessionId) {
    throw new BadRequestError("sessionId is required");
  }

  await ensureSessionOwnership(normalizedSessionId, userId);

  const updates = [];
  const params = [];

  if (title !== undefined) {
    const normalizedTitle = String(title || "").trim();

    if (normalizedTitle.length === 0 || normalizedTitle.length > 255) {
      throw new BadRequestError("title must be between 1 and 255 characters");
    }

    updates.push("title = ?");
    params.push(normalizedTitle);
  }

  if (isArchived !== undefined) {
    updates.push("is_archived = ?");
    params.push(parseBoolean(isArchived) ? 1 : 0);
  }

  if (updates.length === 0) {
    throw new BadRequestError("At least one field must be provided for update");
  }

  params.push(normalizedSessionId, userId);

  await safeExecute(
    `UPDATE chat_sessions
     SET ${updates.join(", ")},
         updated_at = CURRENT_TIMESTAMP
     WHERE session_id = ? AND user_id = ?`,
    params,
  );

  const rows = await safeExecute(
    `SELECT
       session_id,
       title,
       mode,
       is_archived,
       created_at,
       updated_at
     FROM chat_sessions
     WHERE session_id = ? AND user_id = ?
     LIMIT 1`,
    [normalizedSessionId, userId],
  );

  return rows[0];
};

export const deleteChatSessionService = async ({ user, sessionId }) => {
  const userId = ensureUserId(user);
  const normalizedSessionId = normalizeSessionId(sessionId);

  if (!normalizedSessionId) {
    throw new BadRequestError("sessionId is required");
  }

  const result = await safeExecute(
    `DELETE FROM chat_sessions
     WHERE session_id = ? AND user_id = ?`,
    [normalizedSessionId, userId],
  );

  if (!result.affectedRows) {
    throw new NotFoundError("Chat session not found");
  }

  return {
    sessionId: normalizedSessionId,
    deleted: true,
  };
};
