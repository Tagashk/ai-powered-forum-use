import { db, safeExecute } from "../../../../db/config.js";
import {
  BadRequestError,
  NotFoundError,
  UnauthenticatedError,
  ForbiddenError,
} from "../../../utils/errors/index.js";
import { createNotificationService } from "../../notification/notification.service.js";
import { normalizePagination } from "../../../utils/pagination.js";
import {
  applyReputationEvent,
  runInReputationTransaction,
} from "../../reputation/reputation.service.js";

const MIN_ANSWER_LENGTH = 20;
const QUESTION_HASH_REGEX = /^[a-f0-9]{16}$/i;
const VISIBLE_QUESTION_FILTER = `moderation_status = 'visible'`;
const VISIBLE_ANSWER_FILTER = `a.moderation_status = 'visible'`;
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "how",
  "i",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "what",
  "when",
  "where",
  "why",
  "with",
]);

const normalizeSortBy = (sortBy) => (sortBy === "oldest" ? "ASC" : "DESC");

const isUnknownColumnError = (error) =>
  error?.code === "ER_BAD_FIELD_ERROR" ||
  /Unknown column/i.test(error?.message || "");

const requirePositiveInt = (value, fieldName) => {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new BadRequestError(`${fieldName} must be a positive integer`);
  }

  return parsed;
};

const requireAnswerContent = (content) => {
  if (
    typeof content !== "string" ||
    content.trim().length < MIN_ANSWER_LENGTH
  ) {
    throw new BadRequestError(
      `Answer content must be at least ${MIN_ANSWER_LENGTH} characters`,
    );
  }

  return content.trim();
};

const getQuestionById = async (questionId) => {
  let rows;

  try {
    rows = await safeExecute(
      `SELECT question_id, user_id, is_closed
       FROM questions
       WHERE question_id = ?
         AND ${VISIBLE_QUESTION_FILTER}
       LIMIT 1`,
      [questionId],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) throw error;

    try {
      rows = await safeExecute(
        `SELECT question_id, user_id
         FROM questions
         WHERE question_id = ?
           AND ${VISIBLE_QUESTION_FILTER}
         LIMIT 1`,
        [questionId],
      );
    } catch (fallbackError) {
      if (!isUnknownColumnError(fallbackError)) throw fallbackError;
      rows = await safeExecute(
        `SELECT question_id, user_id
         FROM questions
         WHERE question_id = ?
         LIMIT 1`,
        [questionId],
      );
    }
  }

  return rows[0] || null;
};

const getQuestionByHash = async (questionHash) => {
  let rows;

  try {
    rows = await safeExecute(
      `SELECT question_id, user_id, title, content
       FROM questions
       WHERE question_hash = ?
         AND ${VISIBLE_QUESTION_FILTER}
       LIMIT 1`,
      [questionHash],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    rows = await safeExecute(
      `SELECT question_id, user_id, title, content
       FROM questions
       WHERE question_hash = ?
       LIMIT 1`,
      [questionHash],
    );
  }

  return rows[0] || null;
};

const tokenize = (text = "") =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));

const calculateOverlapRatio = (questionText, answerText) => {
  const questionTokens = Array.from(new Set(tokenize(questionText)));
  const answerTokenSet = new Set(tokenize(answerText));

  if (questionTokens.length === 0) {
    return 0;
  }

  let overlapCount = 0;
  for (const token of questionTokens) {
    if (answerTokenSet.has(token)) {
      overlapCount += 1;
    }
  }

  return overlapCount / questionTokens.length;
};

const getAnswerById = async (answerId) => {
  const rows = await safeExecute(
    `SELECT answer_id, question_id, user_id, content, created_at, updated_at
     FROM answers
     WHERE answer_id = ?
     LIMIT 1`,
    [answerId],
  );

  return rows[0] || null;
};

export const createAnswerService = async ({ questionId, content, userId }) => {
  const normalizedQuestionId = requirePositiveInt(questionId, "Question ID");
  const normalizedUserId = requirePositiveInt(userId, "User ID");
  const normalizedContent = requireAnswerContent(content);

  const question = await getQuestionById(normalizedQuestionId);

  if (!question) {
    throw new NotFoundError("Question not found");
  }

  if (Number(question.is_closed) === 1) {
    throw new BadRequestError(
      "This question is closed and no longer accepts answers",
    );
  }

  if (Number(question.user_id) === normalizedUserId) {
    throw new BadRequestError(
      "This is your topic. You can refine the question or wait for someone in the community to respond.",
    );
  }

  const insertResult = await safeExecute(
    `INSERT INTO answers (question_id, user_id, content)
     VALUES (?, ?, ?)`,
    [normalizedQuestionId, normalizedUserId, normalizedContent],
  );

  const answerId = insertResult.insertId;

  await createNotificationService({
    recipientId: Number(question.user_id),
    actorId: normalizedUserId,
    type: "answer",
    questionId: normalizedQuestionId,
    answerId,
  });

  const rows = await safeExecute(
    `SELECT
       a.answer_id,
       a.question_id,
       a.user_id,
       a.content,
       a.created_at,
       a.updated_at,
       u.first_name,
       u.last_name
     FROM answers a
     INNER JOIN users u
       ON u.user_id = a.user_id
     WHERE a.answer_id = ?
     LIMIT 1`,
    [answerId],
  );

  // Notify the question owner about the new answer
  if (rows[0]) {
    const { user_id: questionOwnerId } = await getQuestionById(questionId);
    if (questionOwnerId && questionOwnerId !== normalizedUserId) {
      createNotificationService({
        userId: questionOwnerId,
        type: "new_answer",
        referenceId: answerId,
        data: { questionId: normalizedQuestionId, answerId },
      });
    }
  }

  return rows[0] || null;
};

export const getAnswersService = async (
  questionId,
  sortBy = "newest",
  page = 1,
  limit = 20,
  userId = null,
) => {
  const normalizedQuestionId = requirePositiveInt(questionId, "Question ID");
  const {
    page: normalizedPage,
    limit: normalizedLimit,
    offset,
  } = normalizePagination(page, limit);
  const direction = normalizeSortBy(sortBy);

  let answers;
  try {
    answers = await safeExecute(
      `SELECT
         a.answer_id,
         a.question_id,
         a.user_id,
         a.content,
         a.created_at,
         a.updated_at,
         u.first_name,
         u.last_name,
         COALESCE(a.is_accepted, 0) AS is_accepted,
         COALESCE((SELECT SUM(av.vote) FROM answer_votes av
                   WHERE av.answer_id = a.answer_id), 0) AS vote_score,
         COALESCE((SELECT av.vote FROM answer_votes av
                   WHERE av.answer_id = a.answer_id AND av.user_id = ? LIMIT 1), 0) AS user_vote,
         (SELECT av.reaction_type FROM answer_votes av
          WHERE av.answer_id = a.answer_id AND av.user_id = ? LIMIT 1) AS user_reaction,
         (SELECT COUNT(*) FROM answer_votes av
          WHERE av.answer_id = a.answer_id AND av.reaction_type = 'love') AS love_count,
         (SELECT COUNT(*) FROM answer_votes av
          WHERE av.answer_id = a.answer_id AND av.reaction_type = 'like') AS like_count,
         (SELECT COUNT(*) FROM answer_votes av
          WHERE av.answer_id = a.answer_id AND av.reaction_type = 'dislike') AS dislike_count
       FROM answers a
       INNER JOIN users u ON u.user_id = a.user_id
       WHERE a.question_id = ?
         AND ${VISIBLE_ANSWER_FILTER}
       ORDER BY a.created_at ${direction}
       LIMIT ? OFFSET ?`,
      [userId, userId, normalizedQuestionId, normalizedLimit, offset],
    );
  } catch (error) {
    if (!isUnknownColumnError(error) && error?.code !== "ER_NO_SUCH_TABLE")
      throw error;
    const fallbackSql = `SELECT
         a.answer_id,
         a.question_id,
         a.user_id,
         a.content,
         a.created_at,
         a.updated_at,
         u.first_name,
         u.last_name
       FROM answers a
       INNER JOIN users u ON u.user_id = a.user_id
       WHERE a.question_id = ? AND ${VISIBLE_ANSWER_FILTER}
       ORDER BY a.created_at ${direction}
       LIMIT ? OFFSET ?`;
    try {
      answers = await safeExecute(fallbackSql, [
        normalizedQuestionId,
        normalizedLimit,
        offset,
      ]);
    } catch (fallbackError) {
      if (!isUnknownColumnError(fallbackError)) throw fallbackError;
      answers = await safeExecute(
        fallbackSql.replace(` AND ${VISIBLE_ANSWER_FILTER}`, ""),
        [normalizedQuestionId, normalizedLimit, offset],
      );
    }
  }

  let countRows;
  try {
    countRows = await safeExecute(
      `SELECT COUNT(*) AS total
       FROM answers a
       WHERE a.question_id = ? AND ${VISIBLE_ANSWER_FILTER}`,
      [normalizedQuestionId],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) throw error;
    countRows = await safeExecute(
      `SELECT COUNT(*) AS total FROM answers WHERE question_id = ?`,
      [normalizedQuestionId],
    );
  }

  const total = Number(countRows[0]?.total || 0);
  const totalPages = Math.ceil(total / normalizedLimit);

  return {
    data: answers,
    meta: {
      total,
      page: normalizedPage,
      limit: normalizedLimit,
      totalPages,
      hasNextPage: normalizedPage < totalPages,
      hasPreviousPage: normalizedPage > 1,
    },
  };
};

export const getSingleAnswerService = async (answerId) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");

  let rows;

  try {
    rows = await safeExecute(
      `SELECT
         a.answer_id,
         a.question_id,
         a.user_id,
         a.content,
         a.created_at,
         a.updated_at,
         u.first_name,
         u.last_name
       FROM answers a
       INNER JOIN users u
         ON u.user_id = a.user_id
       WHERE a.answer_id = ?
         AND ${VISIBLE_ANSWER_FILTER}
       LIMIT 1`,
      [normalizedAnswerId],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    rows = await safeExecute(
      `SELECT
         a.answer_id,
         a.question_id,
         a.user_id,
         a.content,
         a.created_at,
         a.updated_at,
         u.first_name,
         u.last_name
       FROM answers a
       INNER JOIN users u
         ON u.user_id = a.user_id
       WHERE a.answer_id = ?
       LIMIT 1`,
      [normalizedAnswerId],
    );
  }

  if (rows.length === 0) {
    throw new NotFoundError("Answer not found");
  }

  return rows[0];
};

export const updateAnswerService = async (
  answerId,
  userId,
  payload = {},
  revisionId = null,
) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");
  const normalizedUserId = requirePositiveInt(userId, "User ID");
  if (
    revisionId !== null &&
    (!Number.isSafeInteger(Number(revisionId)) || Number(revisionId) < 1)
  ) {
    throw new BadRequestError("Revision ID must be a positive integer");
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT a.answer_id, a.user_id, a.content FROM answers a
       INNER JOIN questions q ON q.question_id = a.question_id
       WHERE a.answer_id = ? AND a.moderation_status = 'visible'
         AND q.moderation_status = 'visible' LIMIT 1 FOR UPDATE`,
      [normalizedAnswerId],
    );
    const answer = rows[0];
    if (!answer) throw new NotFoundError("Answer not found");
    if (Number(answer.user_id) !== normalizedUserId) {
      throw new ForbiddenError("You are not authorized to edit this answer");
    }
    if (revisionId !== null) {
      const [revisions] = await connection.execute(
        `SELECT content FROM answer_revisions WHERE revision_id = ? AND answer_id = ?`,
        [revisionId, normalizedAnswerId],
      );
      if (!revisions[0]) throw new NotFoundError("Revision not found");
      payload = { content: revisions[0].content };
    }
    const normalizedContent = requireAnswerContent(payload.content);
    if (normalizedContent !== answer.content) {
      await connection.execute(
        `INSERT INTO answer_revisions (answer_id, editor_id, content) VALUES (?, ?, ?)`,
        [normalizedAnswerId, normalizedUserId, answer.content],
      );
      await connection.execute(
        `UPDATE answers SET content = ? WHERE answer_id = ?`,
        [normalizedContent, normalizedAnswerId],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return getSingleAnswerService(normalizedAnswerId);
};

export const deleteAnswerService = async (answerId, userId) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");
  const normalizedUserId = requirePositiveInt(userId, "User ID");

  const answer = await getAnswerById(normalizedAnswerId);

  if (!answer) {
    throw new NotFoundError("Answer not found");
  }

  if (Number(answer.user_id) !== normalizedUserId) {
    throw new UnauthenticatedError(
      "You are not authorized to delete this answer",
    );
  }

  await safeExecute(
    `DELETE FROM answers
     WHERE answer_id = ?`,
    [normalizedAnswerId],
  );

  return {
    message: "Answer deleted successfully",
  };
};

export const voteAnswerService = async ({
  answerId,
  userId,
  vote,
  reaction = null,
}) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");
  const normalizedUserId = requirePositiveInt(userId, "User ID");
  const normalizedVote = Number(vote);

  if (![-1, 0, 1].includes(normalizedVote)) {
    throw new BadRequestError("Vote must be 1, -1, or 0");
  }

  const normalizedReaction = reaction ? String(reaction).toLowerCase() : null;
  if (
    normalizedReaction &&
    !["love", "like", "dislike"].includes(normalizedReaction)
  ) {
    throw new BadRequestError("Reaction must be love, like, or dislike");
  }

  if (
    normalizedVote !== 0 &&
    normalizedReaction &&
    normalizedVote !== (normalizedReaction === "dislike" ? -1 : 1)
  ) {
    throw new BadRequestError("Vote must match the selected reaction");
  }
  const [answer] = await safeExecute(
    `SELECT a.answer_id, a.question_id, a.user_id FROM answers a
     JOIN questions q ON q.question_id = a.question_id
     WHERE a.answer_id = ? AND a.moderation_status = 'visible'
       AND q.moderation_status = 'visible' LIMIT 1`,
    [normalizedAnswerId],
  );
  if (!answer) throw new NotFoundError("Answer not found");

  await runInReputationTransaction(async (connection) => {
    if (normalizedVote === 0 || normalizedReaction === null) {
      await connection.execute(
        "DELETE FROM answer_votes WHERE answer_id = ? AND user_id = ?",
        [normalizedAnswerId, normalizedUserId],
      );
    } else {
      await connection.execute(
        `INSERT INTO answer_votes (answer_id, user_id, vote, reaction_type)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE vote = VALUES(vote), reaction_type = VALUES(reaction_type), updated_at = CURRENT_TIMESTAMP`,
        [
          normalizedAnswerId,
          normalizedUserId,
          normalizedVote,
          normalizedReaction,
        ],
      );
    }
    await applyReputationEvent(connection, {
      eventKey: `answer_vote:${normalizedAnswerId}:${normalizedUserId}`,
      userId: Number(answer.user_id),
      actorId: normalizedUserId,
      sourceType: "answer_vote",
      sourceId: normalizedAnswerId,
      points: 5,
      active:
        normalizedVote === 1 &&
        normalizedReaction !== null &&
        Number(answer.user_id) !== normalizedUserId,
    });
  });

  if (normalizedVote === 1 && normalizedReaction !== null) {
    await createNotificationService({
      recipientId: Number(answer.user_id),
      actorId: normalizedUserId,
      type: "vote",
      questionId: Number(answer.question_id),
      answerId: normalizedAnswerId,
    });
  }

  const rows = await safeExecute(
    `SELECT
       COALESCE(SUM(vote), 0) AS vote_score,
       COALESCE(SUM(CASE WHEN reaction_type = 'love' THEN 1 ELSE 0 END), 0) AS love_count,
       COALESCE(SUM(CASE WHEN reaction_type = 'like' THEN 1 ELSE 0 END), 0) AS like_count,
       COALESCE(SUM(CASE WHEN reaction_type = 'dislike' THEN 1 ELSE 0 END), 0) AS dislike_count,
       (SELECT reaction_type FROM answer_votes WHERE answer_id = ? AND user_id = ?) AS user_reaction
     FROM answer_votes
     WHERE answer_id = ?`,
    [normalizedAnswerId, normalizedUserId, normalizedAnswerId],
  );

  return {
    answerId: normalizedAnswerId,
    voteScore: Number(rows[0]?.vote_score || 0),
    userReaction: rows[0]?.user_reaction || null,
    loveCount: Number(rows[0]?.love_count || 0),
    likeCount: Number(rows[0]?.like_count || 0),
    dislikeCount: Number(rows[0]?.dislike_count || 0),
  };
};

export const setAcceptedAnswerService = async ({
  answerId,
  questionId,
  userId,
}) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");
  const normalizedQuestionId = requirePositiveInt(questionId, "Question ID");
  const normalizedUserId = requirePositiveInt(userId, "User ID");

  const answer = await runInReputationTransaction(async (connection) => {
    const [questions] = await connection.execute(
      "SELECT question_id, user_id FROM questions WHERE question_id = ? AND moderation_status = 'visible' FOR UPDATE",
      [normalizedQuestionId],
    );
    const question = questions[0];
    if (!question) throw new NotFoundError("Question not found");
    if (Number(question.user_id) !== normalizedUserId) {
      throw new UnauthenticatedError(
        "Only the question owner can accept an answer",
      );
    }
    const [answers] = await connection.execute(
      "SELECT answer_id, question_id, user_id FROM answers WHERE answer_id = ? AND question_id = ? AND moderation_status = 'visible' FOR UPDATE",
      [normalizedAnswerId, normalizedQuestionId],
    );
    if (!answers[0]) throw new NotFoundError("Answer not found");
    const selected = answers[0];
    const [previouslyAccepted] = await connection.execute(
      "SELECT answer_id, user_id FROM answers WHERE question_id = ? AND is_accepted = 1 FOR UPDATE",
      [normalizedQuestionId],
    );
    await connection.execute(
      `UPDATE answers SET is_accepted = 0, accepted_at = NULL, accepted_by = NULL
       WHERE question_id = ?`,
      [normalizedQuestionId],
    );
    await connection.execute(
      `UPDATE answers SET is_accepted = 1, accepted_at = CURRENT_TIMESTAMP, accepted_by = ?
       WHERE answer_id = ? AND question_id = ?`,
      [normalizedUserId, normalizedAnswerId, normalizedQuestionId],
    );
    for (const previous of previouslyAccepted) {
      if (Number(previous.answer_id) === normalizedAnswerId) continue;
      await applyReputationEvent(connection, {
        eventKey: `accepted_answer:${previous.answer_id}`,
        userId: Number(previous.user_id),
        actorId: normalizedUserId,
        sourceType: "accepted_answer",
        sourceId: Number(previous.answer_id),
        points: 15,
        active: false,
      });
    }
    await applyReputationEvent(connection, {
      eventKey: `accepted_answer:${normalizedAnswerId}`,
      userId: Number(selected.user_id),
      actorId: normalizedUserId,
      sourceType: "accepted_answer",
      sourceId: normalizedAnswerId,
      points: 15,
      active: Number(selected.user_id) !== normalizedUserId,
    });
    return selected;
  });

  await createNotificationService({
    recipientId: Number(answer.user_id),
    actorId: normalizedUserId,
    type: "accepted",
    questionId: normalizedQuestionId,
    answerId: normalizedAnswerId,
  });

  return {
    answerId: normalizedAnswerId,
    questionId: normalizedQuestionId,
    isAccepted: true,
  };
};

export const unsetAcceptedAnswerService = async ({
  answerId,
  questionId,
  userId,
}) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");
  const normalizedQuestionId = requirePositiveInt(questionId, "Question ID");
  const normalizedUserId = requirePositiveInt(userId, "User ID");

  await runInReputationTransaction(async (connection) => {
    const [questions] = await connection.execute(
      "SELECT question_id, user_id FROM questions WHERE question_id = ? AND moderation_status = 'visible' FOR UPDATE",
      [normalizedQuestionId],
    );
    const question = questions[0];
    if (!question) throw new NotFoundError("Question not found");
    if (Number(question.user_id) !== normalizedUserId) {
      throw new UnauthenticatedError(
        "Only the question owner can change the accepted answer",
      );
    }
    const [answers] = await connection.execute(
      "SELECT answer_id, user_id FROM answers WHERE answer_id = ? AND question_id = ? FOR UPDATE",
      [normalizedAnswerId, normalizedQuestionId],
    );
    if (!answers[0]) throw new NotFoundError("Answer not found");
    await connection.execute(
      `UPDATE answers SET is_accepted = 0, accepted_at = NULL, accepted_by = NULL
       WHERE answer_id = ? AND question_id = ?`,
      [normalizedAnswerId, normalizedQuestionId],
    );
    await applyReputationEvent(connection, {
      eventKey: `accepted_answer:${normalizedAnswerId}`,
      userId: Number(answers[0].user_id),
      actorId: normalizedUserId,
      sourceType: "accepted_answer",
      sourceId: normalizedAnswerId,
      points: 15,
      active: false,
    });
  });

  return {
    answerId: normalizedAnswerId,
    questionId: normalizedQuestionId,
    isAccepted: false,
  };
};

export const assessAnswerFitService = async ({
  questionHash,
  answerText,
  userId,
}) => {
  if (
    typeof questionHash !== "string" ||
    !QUESTION_HASH_REGEX.test(questionHash.trim())
  ) {
    throw new BadRequestError(
      "Question hash must be a valid 16-character hex string",
    );
  }

  const normalizedAnswer = requireAnswerContent(answerText);
  const question = await getQuestionByHash(questionHash.trim());

  if (!question) {
    throw new NotFoundError("Question not found");
  }

  if (Number(question.user_id) === userId) {
    return {
      level: "Weak",
      note: "You cannot answer your own question. The answer fit check is disabled for questions you authored.",
      metrics: {
        overlapRatio: 0,
        answerLength: normalizedAnswer.length,
        hasCodeSignal: false,
        ownQuestion: true,
      },
    };
  }

  const questionText = `${question.title || ""} ${question.content || ""}`;
  const overlapRatio = calculateOverlapRatio(questionText, normalizedAnswer);
  const answerLength = normalizedAnswer.length;
  const hasCodeSignal =
    /```|`[^`]+`|\b(function|const|let|var|class|import|return|if|else|for|while)\b/i.test(
      normalizedAnswer,
    );

  let level = "Weak";
  let note =
    "This answer is weak and does not clearly address the question. Reference the question details and add practical steps.";

  if (overlapRatio >= 0.35 && answerLength >= 150) {
    level = "Good";
    note = hasCodeSignal
      ? "Your answer is relevant and actionable, and the code detail is a strong plus."
      : "Your answer is relevant and reasonably detailed. Add a short code example or practical steps for extra clarity.";
  } else if (overlapRatio >= 0.15 && answerLength >= 60) {
    level = "Partially Good";
    note =
      "This answer is partially good. It addresses part of the question, but it needs more detail tied to the exact problem and expected result.";
  }

  return {
    level,
    note,
    metrics: {
      overlapRatio: Number(overlapRatio.toFixed(2)),
      answerLength,
      hasCodeSignal,
    },
  };
};

export const listAnswerCommentsService = async (answerId) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");

  return safeExecute(
    `SELECT
       ac.comment_id,
       ac.answer_id,
       ac.user_id,
       ac.content,
       ac.created_at,
       ac.updated_at,
       u.first_name,
       u.last_name
     FROM answer_comments ac
     INNER JOIN users u ON u.user_id = ac.user_id
     WHERE ac.answer_id = ?
     ORDER BY ac.created_at ASC`,
    [normalizedAnswerId],
  );
};

export const createAnswerCommentService = async ({
  answerId,
  userId,
  content,
}) => {
  const normalizedAnswerId = requirePositiveInt(answerId, "Answer ID");
  const normalizedUserId = requirePositiveInt(userId, "User ID");
  const normalizedContent = typeof content === "string" ? content.trim() : "";

  if (normalizedContent.length < 2 || normalizedContent.length > 1000) {
    throw new BadRequestError("Comment must be between 2 and 1000 characters");
  }

  const answer = await getAnswerById(normalizedAnswerId);
  if (!answer) throw new NotFoundError("Answer not found");

  const result = await safeExecute(
    `INSERT INTO answer_comments (answer_id, user_id, content)
     VALUES (?, ?, ?)`,
    [normalizedAnswerId, normalizedUserId, normalizedContent],
  );

  await createNotificationService({
    recipientId: Number(answer.user_id),
    actorId: normalizedUserId,
    type: "comment",
    questionId: Number(answer.question_id),
    answerId: normalizedAnswerId,
    commentId: result.insertId,
  });

  const rows = await safeExecute(
    `SELECT
       ac.comment_id,
       ac.answer_id,
       ac.user_id,
       ac.content,
       ac.created_at,
       ac.updated_at,
       u.first_name,
       u.last_name
     FROM answer_comments ac
     INNER JOIN users u ON u.user_id = ac.user_id
     WHERE ac.comment_id = ?
     LIMIT 1`,
    [result.insertId],
  );

  return rows[0];
};
