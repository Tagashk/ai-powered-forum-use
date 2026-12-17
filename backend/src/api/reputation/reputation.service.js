import { db, safeExecute } from "../../../db/config.js";
import { normalizePagination } from "../../utils/pagination.js";
import { BadRequestError } from "../../utils/errors/index.js";

// All callers use the fixed reputation_events alias `re`; no input becomes SQL.
const qualifyingEvent = `re.is_active = 1 AND (
  (re.source_type = 'question_vote' AND re.actor_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM questions q
    JOIN question_votes qv ON qv.question_id = q.question_id
      AND qv.user_id = re.actor_id AND qv.vote = 1
    WHERE q.question_id = re.source_id AND q.moderation_status = 'visible'
  )) OR
  (re.source_type IN ('accepted_answer', 'answer_vote') AND EXISTS (
    SELECT 1 FROM answers a
    JOIN questions q ON q.question_id = a.question_id
    WHERE a.answer_id = re.source_id AND a.moderation_status = 'visible'
      AND q.moderation_status = 'visible'
      AND (
        (re.source_type = 'accepted_answer' AND a.is_accepted = 1) OR
        (re.source_type = 'answer_vote' AND re.actor_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM answer_votes av
          WHERE av.answer_id = a.answer_id AND av.user_id = re.actor_id AND av.vote = 1
        ))
      )
  ))
)`;

const positiveId = (value, label) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new BadRequestError(`${label} must be a positive integer`);
  return id;
};

export const applyReputationEvent = async (connection, event) => {
  const userId = positiveId(event.userId, "User ID");
  const sourceId = positiveId(event.sourceId, "Source ID");
  const actorId =
    event.actorId == null ? null : positiveId(event.actorId, "Actor ID");
  if (!/^[a-z0-9:_-]{1,191}$/i.test(event.eventKey || "")) {
    throw new BadRequestError("A valid reputation event key is required");
  }
  if (
    !Number.isInteger(event.points) ||
    event.points < 0 ||
    event.points > 1000
  ) {
    throw new BadRequestError(
      "Reputation points are outside the allowed range",
    );
  }

  // Serialize all award and badge calculations for this recipient.
  await connection.execute(
    "SELECT user_id FROM users WHERE user_id = ? FOR UPDATE",
    [userId],
  );
  await connection.execute(
    `INSERT INTO reputation_events
       (event_key, user_id, actor_id, source_type, source_id, points, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       actor_id = VALUES(actor_id), points = VALUES(points),
       is_active = VALUES(is_active), updated_at = CURRENT_TIMESTAMP`,
    [
      event.eventKey,
      userId,
      actorId,
      event.sourceType,
      sourceId,
      event.points,
      event.active ? 1 : 0,
    ],
  );

  // Earned badges are permanent, even if later changes reduce qualifying totals.
  await connection.execute(
    `INSERT IGNORE INTO user_achievements (user_id, achievement_code)
     SELECT ?, d.code
     FROM achievement_definitions d
     CROSS JOIN (
       SELECT COALESCE(SUM(re.points), 0) AS reputation,
         COALESCE(SUM(re.source_type = 'accepted_answer'), 0) AS acceptedAnswers,
         COALESCE(SUM(re.source_type IN ('answer_vote', 'question_vote')), 0) AS helpfulVotes
       FROM reputation_events re
       WHERE re.user_id = ? AND ${qualifyingEvent}
     ) totals
     WHERE CASE d.metric
       WHEN 'reputation' THEN totals.reputation
       WHEN 'accepted_answers' THEN totals.acceptedAnswers
       WHEN 'helpful_votes' THEN totals.helpfulVotes
       ELSE 0
     END >= d.threshold`,
    [userId, userId],
  );
};

export const getUserReputationService = async (userId) => {
  const id = positiveId(userId, "User ID");
  const [summary] = await safeExecute(
    `SELECT COALESCE(SUM(re.points), 0) AS reputation,
       COALESCE(SUM(re.source_type = 'accepted_answer'), 0) AS acceptedAnswers,
       COALESCE(SUM(re.source_type IN ('answer_vote', 'question_vote')), 0) AS helpfulVotes
     FROM reputation_events re WHERE re.user_id = ? AND ${qualifyingEvent}`,
    [id],
  );
  const badges = await safeExecute(
    `SELECT d.code, d.name, d.description, ua.awarded_at AS awardedAt
     FROM user_achievements ua
     JOIN achievement_definitions d ON d.code = ua.achievement_code
     WHERE ua.user_id = ? ORDER BY ua.awarded_at DESC, d.name ASC`,
    [id],
  );
  return {
    reputation: Number(summary?.reputation || 0),
    acceptedAnswers: Number(summary?.acceptedAnswers || 0),
    helpfulVotes: Number(summary?.helpfulVotes || 0),
    badges,
  };
};

export const getReputationLeaderboardService = async ({ page, limit } = {}) => {
  const pagination = normalizePagination(page, limit, {
    defaultLimit: 20,
    maxLimit: 100,
  });
  const [count] = await safeExecute(
    `SELECT COUNT(*) AS total FROM users WHERE account_status = 'active'`,
    [],
  );
  const users = await safeExecute(
    `SELECT u.user_id AS userId, u.first_name AS firstName, u.last_name AS lastName,
       u.avatar_url AS avatarUrl, COALESCE(SUM(re.points), 0) AS reputation
     FROM users u
     LEFT JOIN reputation_events re ON re.user_id = u.user_id AND ${qualifyingEvent}
     WHERE u.account_status = 'active'
     GROUP BY u.user_id, u.first_name, u.last_name, u.avatar_url
     ORDER BY reputation DESC, u.created_at ASC, u.user_id ASC
     LIMIT ? OFFSET ?`,
    [pagination.limit, pagination.offset],
  );
  const total = Number(count?.total || 0);
  return {
    entries: users.map((entry, index) => ({
      ...entry,
      reputation: Number(entry.reputation || 0),
      rank: pagination.offset + index + 1,
    })),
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

export const runInReputationTransaction = async (callback) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};
