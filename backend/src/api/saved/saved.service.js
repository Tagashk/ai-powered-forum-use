import { safeExecute } from "../../../db/config.js";
import { normalizePagination } from "../../utils/pagination.js";
import { BadRequestError, NotFoundError } from "../../utils/errors/index.js";

const positiveId = (value, label) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new BadRequestError(`${label} must be a positive integer`);
  }
  return id;
};

const validateCollectionInput = ({ name, description }) => {
  const normalizedName = typeof name === "string" ? name.trim() : "";
  if (!normalizedName || normalizedName.length > 100) {
    throw new BadRequestError("Collection name must contain 1–100 characters");
  }
  if (
    description != null &&
    (typeof description !== "string" || description.length > 500)
  ) {
    throw new BadRequestError(
      "Collection description must be 500 characters or fewer",
    );
  }
  return { name: normalizedName, description: description?.trim() || null };
};

export const saveItemService = async ({ userId, targetType, targetId }) => {
  const ownerId = positiveId(userId, "User ID");
  const itemId = positiveId(targetId, "Content ID");
  const type = String(targetType || "").toLowerCase();
  const targets = {
    question: {
      table: "question_bookmarks",
      idColumn: "question_id",
      entity: "questions",
    },
    answer: {
      table: "answer_bookmarks",
      idColumn: "answer_id",
      entity: "answers",
    },
  };
  const target = targets[type];
  if (!target)
    throw new BadRequestError("Content type must be question or answer");

  const rows = await safeExecute(
    type === "question"
      ? "SELECT question_id AS id FROM questions WHERE question_id = ? AND moderation_status = 'visible' LIMIT 1"
      : `SELECT a.answer_id AS id FROM answers a JOIN questions q ON q.question_id = a.question_id
         WHERE a.answer_id = ? AND a.moderation_status = 'visible' AND q.moderation_status = 'visible' LIMIT 1`,
    [itemId],
  );
  if (!rows.length) throw new NotFoundError("Visible content not found");

  await safeExecute(
    `INSERT IGNORE INTO ${target.table} (user_id, ${target.idColumn}) VALUES (?, ?)`,
    [ownerId, itemId],
  );
  return { targetType: type, targetId: itemId, saved: true };
};

export const unsaveItemService = async ({ userId, targetType, targetId }) => {
  const ownerId = positiveId(userId, "User ID");
  const itemId = positiveId(targetId, "Content ID");
  const targets = {
    question: { table: "question_bookmarks", idColumn: "question_id" },
    answer: { table: "answer_bookmarks", idColumn: "answer_id" },
  };
  const target = targets[String(targetType || "").toLowerCase()];
  if (!target)
    throw new BadRequestError("Content type must be question or answer");
  await safeExecute(
    `DELETE FROM ${target.table} WHERE user_id = ? AND ${target.idColumn} = ?`,
    [ownerId, itemId],
  );
  return { targetType, targetId: itemId, saved: false };
};

export const getSavedStatusService = async (userId, items = []) => {
  const ownerId = positiveId(userId, "User ID");
  if (!Array.isArray(items) || items.length > 100) {
    throw new BadRequestError("Provide no more than 100 content items");
  }
  const normalized = items.map(({ targetType, targetId }) => ({
    targetType: String(targetType || "").toLowerCase(),
    targetId: positiveId(targetId, "Content ID"),
  }));
  if (
    normalized.some(
      ({ targetType }) => !["question", "answer"].includes(targetType),
    )
  ) {
    throw new BadRequestError("Content type must be question or answer");
  }
  const idsByType = {
    question: [
      ...new Set(
        normalized
          .filter((item) => item.targetType === "question")
          .map((item) => item.targetId),
      ),
    ],
    answer: [
      ...new Set(
        normalized
          .filter((item) => item.targetType === "answer")
          .map((item) => item.targetId),
      ),
    ],
  };
  const savedIds = { question: new Set(), answer: new Set() };
  for (const [type, table, column] of [
    ["question", "question_bookmarks", "question_id"],
    ["answer", "answer_bookmarks", "answer_id"],
  ]) {
    if (!idsByType[type].length) continue;
    const placeholders = idsByType[type].map(() => "?").join(", ");
    const rows = await safeExecute(
      `SELECT ${column} AS id FROM ${table} WHERE user_id = ? AND ${column} IN (${placeholders})`,
      [ownerId, ...idsByType[type]],
    );
    rows.forEach((row) => savedIds[type].add(Number(row.id)));
  }
  return normalized.map(({ targetType, targetId }) => ({
    targetType,
    targetId,
    saved: savedIds[targetType].has(targetId),
  }));
};

export const listSavedItemsService = async ({ userId, page, limit }) => {
  const ownerId = positiveId(userId, "User ID");
  const pagination = normalizePagination(page, limit);
  const [count] = await safeExecute(
    `SELECT
       (SELECT COUNT(*) FROM question_bookmarks qb JOIN questions q ON q.question_id = qb.question_id
        WHERE qb.user_id = ? AND q.moderation_status = 'visible') +
       (SELECT COUNT(*) FROM answer_bookmarks ab JOIN answers a ON a.answer_id = ab.answer_id
        JOIN questions q ON q.question_id = a.question_id
        WHERE ab.user_id = ? AND a.moderation_status = 'visible' AND q.moderation_status = 'visible') AS total`,
    [ownerId, ownerId],
  );
  const items = await safeExecute(
    `SELECT * FROM (
       SELECT 'question' AS targetType, q.question_id AS targetId,
              q.question_hash AS questionHash, q.title AS title, q.content AS excerpt,
              q.created_at AS contentCreatedAt, qb.created_at AS savedAt,
              u.user_id AS authorId, u.first_name AS authorFirstName, u.last_name AS authorLastName
       FROM question_bookmarks qb
       JOIN questions q ON q.question_id = qb.question_id
       JOIN users u ON u.user_id = q.user_id
       WHERE qb.user_id = ? AND q.moderation_status = 'visible'
       UNION ALL
       SELECT 'answer' AS targetType, a.answer_id AS targetId,
              q.question_hash AS questionHash, q.title AS title, a.content AS excerpt,
              a.created_at AS contentCreatedAt, ab.created_at AS savedAt,
              u.user_id AS authorId, u.first_name AS authorFirstName, u.last_name AS authorLastName
       FROM answer_bookmarks ab
       JOIN answers a ON a.answer_id = ab.answer_id
       JOIN questions q ON q.question_id = a.question_id
       JOIN users u ON u.user_id = a.user_id
       WHERE ab.user_id = ? AND a.moderation_status = 'visible' AND q.moderation_status = 'visible'
     ) saved_items
     ORDER BY savedAt DESC, targetType ASC, targetId DESC
     LIMIT ? OFFSET ?`,
    [ownerId, ownerId, pagination.limit, pagination.offset],
  );
  const total = Number(count?.total || 0);
  return {
    items,
    meta: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.ceil(total / pagination.limit),
      hasNextPage: pagination.page * pagination.limit < total,
      hasPreviousPage: pagination.page > 1,
    },
  };
};

export const listCollectionsService = async (userId) => {
  const ownerId = positiveId(userId, "User ID");
  return safeExecute(
    `SELECT c.collection_id AS id, c.name, c.description, c.created_at AS createdAt,
       c.updated_at AS updatedAt,
       (SELECT COUNT(*) FROM collection_questions cq WHERE cq.collection_id = c.collection_id) +
       (SELECT COUNT(*) FROM collection_answers ca WHERE ca.collection_id = c.collection_id) AS itemCount
     FROM collections c WHERE c.user_id = ? ORDER BY c.updated_at DESC, c.collection_id DESC`,
    [ownerId],
  );
};

export const createCollectionService = async (userId, payload = {}) => {
  const ownerId = positiveId(userId, "User ID");
  const input = validateCollectionInput(payload);
  try {
    const result = await safeExecute(
      "INSERT INTO collections (user_id, name, description) VALUES (?, ?, ?)",
      [ownerId, input.name, input.description],
    );
    return { id: result.insertId, ...input };
  } catch (error) {
    if (error?.code === "ER_DUP_ENTRY") {
      throw new BadRequestError("A collection with this name already exists");
    }
    throw error;
  }
};

export const updateCollectionService = async (
  userId,
  collectionId,
  payload = {},
) => {
  const ownerId = positiveId(userId, "User ID");
  const id = positiveId(collectionId, "Collection ID");
  const input = validateCollectionInput(payload);
  const result = await safeExecute(
    `UPDATE collections SET name = ?, description = ?
     WHERE collection_id = ? AND user_id = ?`,
    [input.name, input.description, id, ownerId],
  );
  if (!result.affectedRows) throw new NotFoundError("Collection not found");
  return { id, ...input };
};

export const deleteCollectionService = async (userId, collectionId) => {
  const ownerId = positiveId(userId, "User ID");
  const id = positiveId(collectionId, "Collection ID");
  const result = await safeExecute(
    "DELETE FROM collections WHERE collection_id = ? AND user_id = ?",
    [id, ownerId],
  );
  if (!result.affectedRows) throw new NotFoundError("Collection not found");
  return { id, deleted: true };
};

export const listCollectionItemsService = async (userId, collectionId) => {
  const ownerId = positiveId(userId, "User ID");
  const id = positiveId(collectionId, "Collection ID");
  const [collection] = await safeExecute(
    "SELECT collection_id AS id, name, description FROM collections WHERE collection_id = ? AND user_id = ? LIMIT 1",
    [id, ownerId],
  );
  if (!collection) throw new NotFoundError("Collection not found");
  const items = await safeExecute(
    `SELECT * FROM (
       SELECT 'question' AS targetType, q.question_id AS targetId,
              q.question_hash AS questionHash, q.title, q.content AS excerpt,
              cq.created_at AS addedAt
       FROM collection_questions cq JOIN questions q ON q.question_id = cq.question_id
       WHERE cq.collection_id = ? AND q.moderation_status = 'visible'
       UNION ALL
       SELECT 'answer' AS targetType, a.answer_id AS targetId,
              q.question_hash AS questionHash, q.title, a.content AS excerpt,
              ca.created_at AS addedAt
       FROM collection_answers ca JOIN answers a ON a.answer_id = ca.answer_id
       JOIN questions q ON q.question_id = a.question_id
       WHERE ca.collection_id = ? AND a.moderation_status = 'visible' AND q.moderation_status = 'visible'
     ) collection_items ORDER BY addedAt DESC, targetType ASC, targetId DESC`,
    [id, id],
  );
  return { collection, items };
};

export const addCollectionItemService = async ({
  userId,
  collectionId,
  targetType,
  targetId,
}) => {
  const ownerId = positiveId(userId, "User ID");
  const collection = positiveId(collectionId, "Collection ID");
  const item = positiveId(targetId, "Content ID");
  const type = String(targetType || "").toLowerCase();
  const target =
    type === "question"
      ? {
          table: "collection_questions",
          idColumn: "question_id",
          entity: "questions",
        }
      : type === "answer"
        ? {
            table: "collection_answers",
            idColumn: "answer_id",
            entity: "answers",
          }
        : null;
  if (!target)
    throw new BadRequestError("Content type must be question or answer");

  const [owned] = await safeExecute(
    "SELECT collection_id FROM collections WHERE collection_id = ? AND user_id = ? LIMIT 1",
    [collection, ownerId],
  );
  if (!owned) throw new NotFoundError("Collection not found");
  const [content] = await safeExecute(
    type === "question"
      ? "SELECT question_id FROM questions WHERE question_id = ? AND moderation_status = 'visible' LIMIT 1"
      : `SELECT a.answer_id FROM answers a JOIN questions q ON q.question_id = a.question_id
         WHERE a.answer_id = ? AND a.moderation_status = 'visible' AND q.moderation_status = 'visible' LIMIT 1`,
    [item],
  );
  if (!content) throw new NotFoundError("Visible content not found");
  await safeExecute(
    `INSERT IGNORE INTO ${target.table} (collection_id, ${target.idColumn}) VALUES (?, ?)`,
    [collection, item],
  );
  return {
    collectionId: collection,
    targetType: type,
    targetId: item,
    added: true,
  };
};

export const removeCollectionItemService = async ({
  userId,
  collectionId,
  targetType,
  targetId,
}) => {
  const ownerId = positiveId(userId, "User ID");
  const collection = positiveId(collectionId, "Collection ID");
  const item = positiveId(targetId, "Content ID");
  const target =
    String(targetType || "").toLowerCase() === "question"
      ? { table: "collection_questions", idColumn: "question_id" }
      : String(targetType || "").toLowerCase() === "answer"
        ? { table: "collection_answers", idColumn: "answer_id" }
        : null;
  if (!target)
    throw new BadRequestError("Content type must be question or answer");
  await safeExecute(
    `DELETE ci FROM ${target.table} ci JOIN collections c ON c.collection_id = ci.collection_id
     WHERE ci.collection_id = ? AND ci.${target.idColumn} = ? AND c.user_id = ?`,
    [collection, item, ownerId],
  );
  return { collectionId: collection, targetId: item, removed: true };
};
