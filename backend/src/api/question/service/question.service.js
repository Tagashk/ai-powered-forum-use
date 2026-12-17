import crypto from "node:crypto";

import { db, safeExecute } from "../../../../db/config.js";

import {
  NotFoundError,
  BadRequestError,
  ForbiddenError,
  ServiceUnavailableError,
} from "../../../utils/errors/index.js";

import {
  generateDraftCoachFeedback,
  generateQuestionQueryEmbedding,
  embeddingSettings,
} from "./geminiTextCoach.service.js";

import {
  createQuestionVectorService,
  cosineSimilarity,
} from "./vector.service.js";
import {
  DEFAULT_RECOMMEND_K,
  DEFAULT_RECOMMEND_THRESHOLD,
} from "../../../config/recommend.config.js";
import { normalizePagination } from "../../../utils/pagination.js";
import {
  applyReputationEvent,
  runInReputationTransaction,
} from "../../reputation/reputation.service.js";

const generateQuestionHash = () => crypto.randomBytes(8).toString("hex");
const VISIBLE_QUESTION_FILTER = `q.moderation_status = 'visible'`;

const parseBoolean = (value) =>
  value === true || value === "true" || value === "1";

const normalizeQuestionTags = (tags = []) => {
  if (!Array.isArray(tags) || tags.length > 5) {
    throw new BadRequestError("A question can have at most 5 tags");
  }

  const normalized = [
    ...new Set(tags.map((tag) => String(tag).trim().toLowerCase())),
  ];
  if (
    normalized.some(
      (tag) =>
        tag.length < 1 ||
        tag.length > 32 ||
        !/^[a-z0-9][a-z0-9.+#-]*$/.test(tag),
    )
  ) {
    throw new BadRequestError(
      "Tags must be 1–32 characters and contain valid characters",
    );
  }

  return normalized;
};

const writeQuestionTags = async (connection, questionId, tags) => {
  const normalizedTags = normalizeQuestionTags(tags);
  await connection.execute("DELETE FROM question_tags WHERE question_id = ?", [
    questionId,
  ]);
  for (const name of normalizedTags) {
    await connection.execute(
      "INSERT INTO tags (name) VALUES (?) ON DUPLICATE KEY UPDATE name = VALUES(name)",
      [name],
    );
    const [tagRows] = await connection.execute(
      "SELECT tag_id FROM tags WHERE name = ? LIMIT 1",
      [name],
    );
    await connection.execute(
      "INSERT IGNORE INTO question_tags (question_id, tag_id) VALUES (?, ?)",
      [questionId, tagRows[0].tag_id],
    );
  }
};

const replaceQuestionTags = async (questionId, tags) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();
    await writeQuestionTags(connection, questionId, tags);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const normalizeQuestionPayload = ({ userId, title, content }) => {
  const normalizedUserId = Number(userId);

  if (!Number.isInteger(normalizedUserId) || normalizedUserId < 1) {
    throw new BadRequestError("User ID is required");
  }

  if (typeof title !== "string" || title.trim().length < 5) {
    throw new BadRequestError(
      "Question title must contain at least 5 characters",
    );
  }

  if (typeof content !== "string" || content.trim().length < 10) {
    throw new BadRequestError(
      "Question content must contain at least 10 characters",
    );
  }

  return {
    userId: normalizedUserId,
    title: title.trim(),
    content: content.trim(),
  };
};

const getQuestionSelectSql = (whereClause = "") => `
  SELECT
    q.question_id,
    q.question_hash,
    q.user_id,
    q.title,
    q.content,
    q.is_closed,
    q.created_at,
    q.updated_at,
    u.first_name,
    u.last_name,
    COUNT(a.answer_id) AS answer_count,
    (SELECT GROUP_CONCAT(t.name ORDER BY t.name SEPARATOR ',')
      FROM question_tags qt
      INNER JOIN tags t ON t.tag_id = qt.tag_id
      WHERE qt.question_id = q.question_id) AS tags
  FROM questions q
  INNER JOIN users u
    ON q.user_id = u.user_id
  LEFT JOIN answers a
    ON q.question_id = a.question_id
  ${whereClause ? `WHERE ${whereClause}` : ""}
  GROUP BY
    q.question_id,
    q.question_hash,
    q.user_id,
    q.title,
    q.content,
    q.is_closed,
    q.created_at,
    q.updated_at,
    u.first_name,
    u.last_name
`;

const findQuestionById = async (questionId) => {
  let rows;

  try {
    rows = await safeExecute(
      `${getQuestionSelectSql(`${VISIBLE_QUESTION_FILTER} AND q.question_id = ?`)}
       LIMIT 1`,
      [questionId],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    rows = await safeExecute(
      `${getQuestionSelectSql("q.question_id = ?")}
       LIMIT 1`,
      [questionId],
    );
  }

  return rows[0] || null;
};

const findQuestionByHash = async (questionHash) => {
  let rows;

  try {
    rows = await safeExecute(
      `${getQuestionSelectSql(`${VISIBLE_QUESTION_FILTER} AND q.question_hash = ?`)}
       LIMIT 1`,
      [questionHash],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    rows = await safeExecute(
      `${getQuestionSelectSql("q.question_hash = ?")}
       LIMIT 1`,
      [questionHash],
    );
  }

  return rows[0] || null;
};

const buildQuestionFilters = ({ search, mine, userId, tag }) => {
  const filters = [VISIBLE_QUESTION_FILTER];
  const params = [];

  if (parseBoolean(mine)) {
    filters.push("q.user_id = ?");
    params.push(userId);
  }

  if (typeof tag === "string" && tag.trim()) {
    filters.push(
      `EXISTS (
        SELECT 1 FROM question_tags qt
        INNER JOIN tags t ON t.tag_id = qt.tag_id
        WHERE qt.question_id = q.question_id AND t.name = ?
      )`,
    );
    params.push(tag.trim().toLowerCase());
  }

  if (typeof search === "string" && search.trim()) {
    filters.push(
      `MATCH(q.title, q.content) AGAINST(? IN NATURAL LANGUAGE MODE)`,
    );
    params.push(search.trim());
  }

  return { filters, params };
};

const runFullTextQuestionSearch = async ({
  search,
  mine,
  userId,
  tag,
  limit = 20,
  offset = 0,
}) => {
  const { filters, params } = buildQuestionFilters({
    search,
    mine,
    userId,
    tag,
  });
  const baseSql = getQuestionSelectSql(filters.join(" AND "));
  const sql = `${baseSql} ORDER BY q.created_at DESC LIMIT ? OFFSET ?`;

  try {
    return await safeExecute(sql, [...params, limit, offset]);
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    const fallbackFilters = filters.filter(
      (filter) => filter !== VISIBLE_QUESTION_FILTER,
    );
    const fallbackSql = `${getQuestionSelectSql(fallbackFilters.join(" AND "))} ORDER BY q.created_at DESC LIMIT ? OFFSET ?`;
    return safeExecute(fallbackSql, [...params, limit, offset]);
  }
};

const runFallbackQuestionSearch = async ({
  search,
  mine,
  userId,
  tag,
  limit = 20,
  offset = 0,
}) => {
  const filters = [VISIBLE_QUESTION_FILTER];
  const params = [];

  if (parseBoolean(mine)) {
    filters.push("q.user_id = ?");
    params.push(userId);
  }

  if (typeof tag === "string" && tag.trim()) {
    filters.push(
      `EXISTS (
        SELECT 1 FROM question_tags qt
        INNER JOIN tags t ON t.tag_id = qt.tag_id
        WHERE qt.question_id = q.question_id AND t.name = ?
      )`,
    );
    params.push(tag.trim().toLowerCase());
  }

  const normalizedSearch = search.trim();
  const terms = normalizedSearch
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2)
    .slice(0, 6);

  if (terms.length > 0) {
    const termFilters = terms.map(() => "(q.title LIKE ? OR q.content LIKE ?)");
    filters.push(`(${termFilters.join(" OR ")})`);

    for (const term of terms) {
      const pattern = `%${term}%`;
      params.push(pattern, pattern);
    }
  } else {
    filters.push("(q.title LIKE ? OR q.content LIKE ?)");
    const pattern = `%${normalizedSearch}%`;
    params.push(pattern, pattern);
  }

  const baseSql = getQuestionSelectSql(filters.join(" AND "));
  const sql = `${baseSql} ORDER BY q.created_at DESC LIMIT ? OFFSET ?`;

  try {
    return await safeExecute(sql, [...params, limit, offset]);
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    const fallbackFilters = filters.filter(
      (filter) => filter !== VISIBLE_QUESTION_FILTER,
    );
    const fallbackSql = `${getQuestionSelectSql(fallbackFilters.join(" AND "))} ORDER BY q.created_at DESC LIMIT ? OFFSET ?`;
    return safeExecute(fallbackSql, [...params, limit, offset]);
  }
};

const parseStoredEmbedding = (embedding) => {
  const parsed =
    typeof embedding === "string" ? JSON.parse(embedding) : embedding;

  if (!Array.isArray(parsed)) {
    throw new Error("Invalid stored embedding");
  }

  return parsed;
};

const isUnknownColumnError = (error) =>
  error?.code === "ER_BAD_FIELD_ERROR" ||
  /Unknown column/i.test(error?.message || "");

// AI DRAFT COACH
export const generateQuestionDraftCoachService = async ({ title, content }) => {
  if (typeof title !== "string" || title.trim().length < 5) {
    throw new BadRequestError(
      "Question title must contain at least 5 characters",
    );
  }

  if (typeof content !== "string" || content.trim().length < 10) {
    throw new BadRequestError(
      "Question content must contain at least 10 characters",
    );
  }

  try {
    return await generateDraftCoachFeedback({
      title: title.trim(),
      content: content.trim(),
    });
  } catch (error) {
    console.error("[questions] draft coaching failed", error);
    throw new ServiceUnavailableError(
      "Draft coaching is temporarily unavailable. Please try again later.",
    );
  }
};

// CREATE QUESTION
export const createQuestionService = async ({
  userId,
  title,
  content,
  tags = [],
}) => {
  const normalized = normalizeQuestionPayload({ userId, title, content });
  normalized.tags = normalizeQuestionTags(tags);

  // Generate a unique 16-character question hash.
  const questionHash = generateQuestionHash();

  // Insert the question into MySQL.
  const insertSql = `
    INSERT INTO questions (
      question_hash,
      user_id,
      title,
      content
    )
    VALUES (?, ?, ?, ?)
  `;

  const insertResult = await safeExecute(insertSql, [
    questionHash,
    normalized.userId,
    normalized.title,
    normalized.content,
  ]);

  const questionId = insertResult.insertId;

  if (!questionId) {
    throw new Error("Question was created, but its ID could not be retrieved");
  }

  await replaceQuestionTags(questionId, normalized.tags);

  // Generate and save the Gemini embedding.
  // If embedding generation fails, keep the question and report the failure.
  let embeddingStatus = "ready";

  try {
    await createQuestionVectorService(
      questionId,
      normalized.title,
      normalized.content,
    );
  } catch (error) {
    embeddingStatus = "failed";

    console.error(
      `Embedding generation failed for question ${questionId}:`,
      error.message,
    );
  }

  // Retrieve the newly created question.
  const question = await findQuestionById(questionId);

  return {
    question,
    embeddingStatus,
  };
};

export const updateQuestionService = async (
  questionHash,
  userId,
  payload = {},
  revisionId = null,
) => {
  const normalizedUserId = Number(userId);
  if (!Number.isInteger(normalizedUserId) || normalizedUserId < 1) {
    throw new BadRequestError("User ID is required");
  }
  if (
    revisionId !== null &&
    (!Number.isSafeInteger(Number(revisionId)) || Number(revisionId) < 1)
  ) {
    throw new BadRequestError("Revision ID must be a positive integer");
  }
  const connection = await db.getConnection();
  let existing, nextTitle, nextContent, contentChanged;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT question_id, user_id, title, content, is_closed
       FROM questions WHERE question_hash = ? AND moderation_status = 'visible'
       LIMIT 1 FOR UPDATE`,
      [questionHash],
    );
    existing = rows[0];
    if (!existing) throw new NotFoundError("Question not found");
    if (Number(existing.user_id) !== normalizedUserId) {
      throw new ForbiddenError(
        "Only the question author can update this question",
      );
    }
    if (revisionId !== null) {
      const [revisions] = await connection.execute(
        `SELECT title, content, tags FROM question_revisions
         WHERE revision_id = ? AND question_id = ?`,
        [revisionId, existing.question_id],
      );
      if (!revisions[0]) throw new NotFoundError("Revision not found");
      const revision = revisions[0];
      payload = {
        title: revision.title,
        content: revision.content,
        tags:
          typeof revision.tags === "string"
            ? JSON.parse(revision.tags)
            : revision.tags,
      };
    }
    const updates = [];
    const params = [];
    nextTitle = existing.title;
    nextContent = existing.content;

    if (payload.title !== undefined) {
      if (
        typeof payload.title !== "string" ||
        payload.title.trim().length < 5 ||
        payload.title.trim().length > 255
      ) {
        throw new BadRequestError(
          "Question title must contain 5–255 characters",
        );
      }
      nextTitle = payload.title.trim();
      updates.push("title = ?");
      params.push(nextTitle);
    }

    if (payload.content !== undefined) {
      if (
        typeof payload.content !== "string" ||
        payload.content.trim().length < 10
      ) {
        throw new BadRequestError(
          "Question content must contain at least 10 characters",
        );
      }
      nextContent = payload.content.trim();
      updates.push("content = ?");
      params.push(nextContent);
    }

    if (payload.isClosed !== undefined) {
      if (typeof payload.isClosed !== "boolean") {
        throw new BadRequestError("isClosed must be a boolean");
      }
      updates.push("is_closed = ?");
      params.push(payload.isClosed ? 1 : 0);
    }

    const tagsProvided = Object.hasOwn(payload, "tags");
    const normalizedTags = tagsProvided
      ? normalizeQuestionTags(payload.tags)
      : null;
    if (!updates.length && !tagsProvided) {
      throw new BadRequestError("Provide at least one field to update");
    }
    contentChanged =
      nextTitle !== existing.title || nextContent !== existing.content;
    if (contentChanged) {
      const [tagRows] = await connection.execute(
        `SELECT t.name FROM question_tags qt JOIN tags t ON t.tag_id = qt.tag_id
         WHERE qt.question_id = ? ORDER BY t.name`,
        [existing.question_id],
      );
      await connection.execute(
        `INSERT INTO question_revisions (question_id, editor_id, title, content, tags)
         VALUES (?, ?, ?, ?, ?)`,
        [
          existing.question_id,
          normalizedUserId,
          existing.title,
          existing.content,
          JSON.stringify(tagRows.map((row) => row.name)),
        ],
      );
    }
    if (updates.length) {
      params.push(existing.question_id);
      await connection.execute(
        `UPDATE questions SET ${updates.join(", ")} WHERE question_id = ?`,
        params,
      );
    }
    if (tagsProvided)
      await writeQuestionTags(connection, existing.question_id, normalizedTags);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  let embeddingStatus = "unchanged";
  if (contentChanged) {
    embeddingStatus = "ready";
    try {
      await createQuestionVectorService(
        existing.question_id,
        nextTitle,
        nextContent,
      );
    } catch (error) {
      embeddingStatus = "failed";
      console.error(
        `Embedding refresh failed for question ${existing.question_id}:`,
        error.message,
      );
    }
  }

  return {
    question: await findQuestionByHash(questionHash),
    embeddingStatus,
  };
};

export const deleteQuestionService = async (questionHash, userId) => {
  const normalizedUserId = Number(userId);
  if (!Number.isInteger(normalizedUserId) || normalizedUserId < 1) {
    throw new BadRequestError("User ID is required");
  }

  const rows = await safeExecute(
    `SELECT question_id, user_id
     FROM questions
     WHERE question_hash = ? AND moderation_status = 'visible'
     LIMIT 1`,
    [questionHash],
  );
  const question = rows[0];
  if (!question) throw new NotFoundError("Question not found");
  if (Number(question.user_id) !== normalizedUserId) {
    throw new ForbiddenError(
      "Only the question author can delete this question",
    );
  }

  await safeExecute(
    "UPDATE questions SET moderation_status = 'deleted' WHERE question_id = ?",
    [question.question_id],
  );
  await safeExecute("DELETE FROM question_vectors WHERE question_id = ?", [
    question.question_id,
  ]);
};

export const getQuestionTagsService = async () => {
  const rows = await safeExecute(
    `SELECT DISTINCT t.name
     FROM tags t
     INNER JOIN question_tags qt ON qt.tag_id = t.tag_id
     INNER JOIN questions q ON q.question_id = qt.question_id
     WHERE q.moderation_status = 'visible'
     ORDER BY t.name ASC`,
    [],
  );
  return rows.map((row) => row.name);
};

// GET ALL QUESTIONS
export const getQuestionsService = async ({
  search,
  mine,
  tag,
  userId,
  page = 1,
  limit = 20,
}) => {
  const {
    page: normalizedPage,
    limit: normalizedLimit,
    offset,
  } = normalizePagination(page, limit);

  let questions = await runFullTextQuestionSearch({
    search,
    mine,
    userId,
    tag,
    limit: normalizedLimit,
    offset,
  });

  let usedFallback = false;

  if (search && search.trim() && questions.length === 0) {
    usedFallback = true;
    questions = await runFallbackQuestionSearch({
      search,
      mine,
      userId,
      tag,
      limit: normalizedLimit,
      offset,
    });
  }

  const countFilters = usedFallback
    ? (() => {
        const filters = [VISIBLE_QUESTION_FILTER];
        const params = [];
        if (parseBoolean(mine)) {
          filters.push("q.user_id = ?");
          params.push(userId);
        }
        if (typeof tag === "string" && tag.trim()) {
          filters.push(
            `EXISTS (
              SELECT 1 FROM question_tags qt
              INNER JOIN tags t ON t.tag_id = qt.tag_id
              WHERE qt.question_id = q.question_id AND t.name = ?
            )`,
          );
          params.push(tag.trim().toLowerCase());
        }
        const terms = String(search || "")
          .trim()
          .split(/\s+/)
          .filter((term) => term.length >= 2)
          .slice(0, 6);
        if (terms.length) {
          filters.push(
            `(${terms.map(() => "(q.title LIKE ? OR q.content LIKE ?)").join(" OR ")})`,
          );
          terms.forEach((term) => {
            const pattern = `%${term}%`;
            params.push(pattern, pattern);
          });
        }
        return { filters, params };
      })()
    : buildQuestionFilters({ search, mine, userId, tag });

  const countSql = `
    SELECT COUNT(*) AS total
    FROM questions q
    INNER JOIN users u ON q.user_id = u.user_id
    WHERE ${countFilters.filters.join(" AND ")}
  `;

  let countRows;
  try {
    countRows = await safeExecute(countSql, countFilters.params);
  } catch (error) {
    if (!isUnknownColumnError(error)) throw error;
    const fallbackFilters = countFilters.filters.filter(
      (filter) => filter !== VISIBLE_QUESTION_FILTER,
    );
    countRows = await safeExecute(
      `SELECT COUNT(*) AS total
       FROM questions q
       INNER JOIN users u ON q.user_id = u.user_id
       ${fallbackFilters.length ? `WHERE ${fallbackFilters.join(" AND ")}` : ""}`,
      countFilters.params,
    );
  }

  const total = Number(countRows[0]?.total || 0);
  const totalPages = Math.ceil(total / normalizedLimit);

  return {
    data: questions,
    meta: {
      total,
      page: normalizedPage,
      limit: normalizedLimit,
      totalPages,
      hasNextPage: normalizedPage < totalPages,
      hasPreviousPage: normalizedPage > 1,
      mine: parseBoolean(mine),
      search: search?.trim() || null,
    },
  };
};

// GET ONE QUESTION AND ITS ANSWERS
export const getSingleQuestionService = async (questionHash, userId = null) => {
  const question = await findQuestionByHash(questionHash);

  if (!question) {
    throw new NotFoundError("Question not found");
  }

  try {
    const voteRows = await safeExecute(
      `SELECT
         COALESCE((SELECT SUM(vote) FROM question_votes WHERE question_id = ?), 0) AS vote_score,
         COALESCE((SELECT vote FROM question_votes WHERE question_id = ? AND user_id = ? LIMIT 1), 0) AS user_vote,
         (SELECT reaction_type FROM question_votes WHERE question_id = ? AND user_id = ? LIMIT 1) AS user_reaction,
         COALESCE((SELECT COUNT(*) FROM question_votes WHERE question_id = ? AND reaction_type = 'love'), 0) AS love_count,
         COALESCE((SELECT COUNT(*) FROM question_votes WHERE question_id = ? AND reaction_type = 'like'), 0) AS like_count,
         COALESCE((SELECT COUNT(*) FROM question_votes WHERE question_id = ? AND reaction_type = 'dislike'), 0) AS dislike_count`,
      [
        question.question_id,
        question.question_id,
        userId,
        question.question_id,
        userId,
        question.question_id,
        question.question_id,
        question.question_id,
      ],
    );
    question.voteScore = Number(voteRows[0]?.vote_score || 0);
    question.userVote = Number(voteRows[0]?.user_vote || 0);
    question.userReaction = voteRows[0]?.user_reaction || null;
    question.loveCount = Number(voteRows[0]?.love_count || 0);
    question.likeCount = Number(voteRows[0]?.like_count || 0);
    question.dislikeCount = Number(voteRows[0]?.dislike_count || 0);
  } catch (error) {
    if (error?.code !== "ER_NO_SUCH_TABLE") throw error;
    question.voteScore = 0;
    question.userVote = 0;
  }

  const fallbackAnswerSql = `
    SELECT
      a.answer_id,
      a.user_id,
      a.content,
      a.created_at,
      u.first_name,
      u.last_name,
      0 AS is_accepted,
      0 AS vote_score,
      0 AS user_vote
    FROM answers a
    INNER JOIN users u
      ON a.user_id = u.user_id
    WHERE a.question_id = ?
    ORDER BY a.created_at DESC
  `;

  const answerSql = `
    SELECT
      a.answer_id,
      a.user_id,
      a.content,
      a.created_at,
      u.first_name,
      u.last_name,
      COALESCE(a.is_accepted, 0) AS is_accepted,
      COALESCE((
        SELECT SUM(av.vote)
        FROM answer_votes av
        WHERE av.answer_id = a.answer_id
      ), 0) AS vote_score,
      COALESCE((
        SELECT av.vote
        FROM answer_votes av
        WHERE av.answer_id = a.answer_id AND av.user_id = ?
        LIMIT 1
      ), 0) AS user_vote,
      (SELECT av.reaction_type FROM answer_votes av
       WHERE av.answer_id = a.answer_id AND av.user_id = ? LIMIT 1) AS user_reaction,
      COALESCE((SELECT COUNT(*) FROM answer_votes av
       WHERE av.answer_id = a.answer_id AND av.reaction_type = 'love'), 0) AS love_count,
      COALESCE((SELECT COUNT(*) FROM answer_votes av
       WHERE av.answer_id = a.answer_id AND av.reaction_type = 'like'), 0) AS like_count,
      COALESCE((SELECT COUNT(*) FROM answer_votes av
       WHERE av.answer_id = a.answer_id AND av.reaction_type = 'dislike'), 0) AS dislike_count
    FROM answers a
    INNER JOIN users u
      ON a.user_id = u.user_id
    WHERE a.question_id = ?
      AND a.moderation_status = 'visible'
    ORDER BY a.is_accepted DESC, a.created_at DESC
  `;

  let answers;

  try {
    answers = await safeExecute(answerSql, [
      userId,
      userId,
      question.question_id,
    ]);
  } catch (error) {
    const canUseFallback =
      isUnknownColumnError(error) || error?.code === "ER_NO_SUCH_TABLE";

    if (!canUseFallback) throw error;

    try {
      answers = await safeExecute(
        fallbackAnswerSql.replace(
          "WHERE a.question_id = ?",
          "WHERE a.question_id = ? AND a.moderation_status = 'visible'",
        ),
        [question.question_id],
      );
    } catch (fallbackError) {
      if (!isUnknownColumnError(fallbackError)) throw fallbackError;
      answers = await safeExecute(fallbackAnswerSql, [question.question_id]);
    }
  }

  return {
    question,
    answers,
    answersMeta: {
      total: answers.length,
    },
  };
};

// SEMANTIC SEARCH
export const searchQuestionsSemanticService = async (
  searchText,
  {
    k = DEFAULT_RECOMMEND_K,
    threshold = DEFAULT_RECOMMEND_THRESHOLD,
    tag,
  } = {},
) => {
  if (typeof searchText !== "string" || !searchText.trim()) {
    throw new BadRequestError("Search text is required");
  }

  if (!Number.isInteger(k) || k < 1 || k > 20) {
    throw new BadRequestError("k must be between 1 and 20");
  }

  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new BadRequestError("Threshold must be between 0 and 1");
  }

  let queryEmbedding;

  try {
    queryEmbedding = await generateQuestionQueryEmbedding(searchText.trim());
  } catch (error) {
    console.error("[questions] semantic search embedding failed", error);
    throw new ServiceUnavailableError(
      "Semantic search is temporarily unavailable. Please try again later.",
    );
  }

  const normalizedTag = typeof tag === "string" ? tag.trim().toLowerCase() : "";
  const tagFilter = normalizedTag
    ? `AND EXISTS (
        SELECT 1 FROM question_tags qt
        INNER JOIN tags t ON t.tag_id = qt.tag_id
        WHERE qt.question_id = q.question_id AND t.name = ?
      )`
    : "";
  const tagParams = normalizedTag ? [normalizedTag] : [];

  let rows;

  try {
    rows = await safeExecute(
      `SELECT
         q.question_id,
         q.question_hash,
         q.title,
         q.content,
         q.user_id,
         q.created_at,
         q.is_closed,
         u.first_name,
         u.last_name,
         (SELECT COUNT(*) FROM answers a
          WHERE a.question_id = q.question_id
            AND a.moderation_status = 'visible') AS answer_count,
         (SELECT GROUP_CONCAT(t.name ORDER BY t.name SEPARATOR ',')
          FROM question_tags qt
          INNER JOIN tags t ON t.tag_id = qt.tag_id
          WHERE qt.question_id = q.question_id) AS tags,
         v.embedding
       FROM question_vectors v
       INNER JOIN questions q
         ON q.question_id = v.question_id
       INNER JOIN users u
         ON u.user_id = q.user_id
       WHERE v.status = 'ready'
         AND q.moderation_status = 'visible'
         AND v.model_name = ?
        AND v.dimensions = ?
        ${tagFilter}`,
      [embeddingSettings.model, embeddingSettings.dimensions, ...tagParams],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    rows = await safeExecute(
      `SELECT
         q.question_id,
         q.question_hash,
         q.title,
         q.content,
         q.user_id,
         q.created_at,
         q.is_closed,
         u.first_name,
         u.last_name,
         (SELECT COUNT(*) FROM answers a
          WHERE a.question_id = q.question_id
            AND a.moderation_status = 'visible') AS answer_count,
         (SELECT GROUP_CONCAT(t.name ORDER BY t.name SEPARATOR ',')
          FROM question_tags qt
          INNER JOIN tags t ON t.tag_id = qt.tag_id
          WHERE qt.question_id = q.question_id) AS tags,
         v.embedding
       FROM question_vectors v
       INNER JOIN questions q
         ON q.question_id = v.question_id
       INNER JOIN users u
         ON u.user_id = q.user_id
       WHERE v.status = 'ready'
         AND q.moderation_status = 'visible'
         ${tagFilter}`,
      tagParams,
    );
  }

  const results = rows
    .map((row) => {
      try {
        const storedEmbedding = parseStoredEmbedding(row.embedding);

        const similarity = cosineSimilarity(queryEmbedding, storedEmbedding);

        return {
          question_id: row.question_id,
          question_hash: row.question_hash,
          title: row.title,
          content: row.content,
          user_id: row.user_id,
          first_name: row.first_name,
          last_name: row.last_name,
          created_at: row.created_at,
          is_closed: row.is_closed,
          answer_count: Number(row.answer_count || 0),
          tags: row.tags || "",
          similarity: Number(similarity.toFixed(4)),
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .filter((item) => item.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k);

  return {
    searchText,
    total: results.length,
    results,
  };
};

// SIMILAR QUESTIONS
export { getSimilarQuestionsService } from "./vector.service.js";

// VOTE QUESTION
export const voteQuestionService = async ({
  questionId,
  userId,
  vote,
  reaction = null,
}) => {
  const normalizedQuestionId = Number(questionId);
  const normalizedUserId = Number(userId);
  const normalizedVote = Number(vote);

  if (!Number.isInteger(normalizedQuestionId) || normalizedQuestionId < 1)
    throw new BadRequestError("A valid question ID is required");

  const normalizedReaction = reaction ? String(reaction).toLowerCase() : null;
  if (
    normalizedReaction &&
    !["love", "like", "dislike"].includes(normalizedReaction)
  )
    throw new BadRequestError("Reaction must be love, like, or dislike");

  const questionRows = await safeExecute(
    "SELECT question_id, user_id FROM questions WHERE question_id = ? AND moderation_status = 'visible' LIMIT 1",
    [normalizedQuestionId],
  );
  if (!questionRows.length) throw new NotFoundError("Question not found");

  const question = questionRows[0];
  const storedVote = normalizedReaction === "dislike" ? -1 : 1;
  await runInReputationTransaction(async (connection) => {
    if (normalizedReaction === null || normalizedVote === 0) {
      await connection.execute(
        "DELETE FROM question_votes WHERE question_id = ? AND user_id = ?",
        [normalizedQuestionId, normalizedUserId],
      );
    } else {
      await connection.execute(
        `INSERT INTO question_votes (question_id, user_id, vote, reaction_type)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE vote = VALUES(vote), reaction_type = VALUES(reaction_type), updated_at = CURRENT_TIMESTAMP`,
        [
          normalizedQuestionId,
          normalizedUserId,
          storedVote,
          normalizedReaction,
        ],
      );
    }
    await applyReputationEvent(connection, {
      eventKey: `question_vote:${normalizedQuestionId}:${normalizedUserId}`,
      userId: Number(question.user_id),
      actorId: normalizedUserId,
      sourceType: "question_vote",
      sourceId: normalizedQuestionId,
      points: 2,
      active:
        normalizedVote !== 0 &&
        storedVote === 1 &&
        normalizedReaction !== null &&
        Number(question.user_id) !== normalizedUserId,
    });
  });

  const rows = await safeExecute(
    `SELECT
       COALESCE(SUM(vote), 0) AS vote_score,
       COALESCE(SUM(CASE WHEN reaction_type = 'love' THEN 1 ELSE 0 END), 0) AS love_count,
       COALESCE(SUM(CASE WHEN reaction_type = 'like' THEN 1 ELSE 0 END), 0) AS like_count,
       COALESCE(SUM(CASE WHEN reaction_type = 'dislike' THEN 1 ELSE 0 END), 0) AS dislike_count,
       (SELECT reaction_type FROM question_votes WHERE question_id = ? AND user_id = ? LIMIT 1) AS user_reaction
     FROM question_votes
     WHERE question_id = ?`,
    [normalizedQuestionId, normalizedUserId, normalizedQuestionId],
  );

  return {
    questionId: normalizedQuestionId,
    voteScore: Number(rows[0]?.vote_score || 0),
    userReaction: rows[0]?.user_reaction || null,
    loveCount: Number(rows[0]?.love_count || 0),
    likeCount: Number(rows[0]?.like_count || 0),
    dislikeCount: Number(rows[0]?.dislike_count || 0),
  };
};
