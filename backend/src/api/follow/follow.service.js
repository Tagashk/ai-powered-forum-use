import { safeExecute } from "../../../db/config.js";
import { normalizePagination } from "../../utils/pagination.js";
import { BadRequestError, NotFoundError } from "../../utils/errors/index.js";

const positiveId = (value, label) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new BadRequestError(`${label} must be a positive integer`);
  return id;
};

export const getFollowSettingsService = async (userId) => {
  const id = positiveId(userId, "User ID");
  const tags = await safeExecute(
    `SELECT t.tag_id AS id, t.name, (tf.user_id IS NOT NULL) AS isFollowing
     FROM tags t LEFT JOIN tag_follows tf ON tf.tag_id = t.tag_id AND tf.user_id = ?
     ORDER BY t.name ASC`,
    [id],
  );
  const developers = await safeExecute(
    `SELECT u.user_id AS id, u.first_name AS firstName, u.last_name AS lastName,
       u.avatar_url AS avatarUrl, uf.created_at AS followedAt
     FROM user_follows uf JOIN users u ON u.user_id = uf.followed_id
     WHERE uf.follower_id = ? AND u.account_status = 'active'
     ORDER BY u.first_name ASC, u.last_name ASC`,
    [id],
  );
  return { tags, developers };
};

export const setTagFollowService = async (userId, tagId, shouldFollow) => {
  const follower = positiveId(userId, "User ID");
  const tag = positiveId(tagId, "Tag ID");
  const [exists] = await safeExecute(
    "SELECT tag_id FROM tags WHERE tag_id = ? LIMIT 1",
    [tag],
  );
  if (!exists) throw new NotFoundError("Topic not found");
  if (shouldFollow) {
    await safeExecute(
      "INSERT IGNORE INTO tag_follows (user_id, tag_id) VALUES (?, ?)",
      [follower, tag],
    );
  } else {
    await safeExecute(
      "DELETE FROM tag_follows WHERE user_id = ? AND tag_id = ?",
      [follower, tag],
    );
  }
  return { tagId: tag, following: Boolean(shouldFollow) };
};

export const setDeveloperFollowService = async (
  userId,
  targetUserId,
  shouldFollow,
) => {
  const follower = positiveId(userId, "User ID");
  const followed = positiveId(targetUserId, "Developer ID");
  if (follower === followed)
    throw new BadRequestError("You cannot follow yourself");
  const [target] = await safeExecute(
    "SELECT user_id FROM users WHERE user_id = ? AND account_status = 'active' LIMIT 1",
    [followed],
  );
  if (!target) throw new NotFoundError("Developer not found");
  if (shouldFollow) {
    await safeExecute(
      "INSERT IGNORE INTO user_follows (follower_id, followed_id) VALUES (?, ?)",
      [follower, followed],
    );
  } else {
    await safeExecute(
      "DELETE FROM user_follows WHERE follower_id = ? AND followed_id = ?",
      [follower, followed],
    );
  }
  return { userId: followed, following: Boolean(shouldFollow) };
};

export const getPersonalizedFeedService = async ({ userId, page, limit }) => {
  const follower = positiveId(userId, "User ID");
  const pagination = normalizePagination(page, limit, {
    defaultLimit: 20,
    maxLimit: 100,
  });
  const matchClause = `q.moderation_status = 'visible' AND (
    EXISTS (SELECT 1 FROM user_follows uf WHERE uf.follower_id = ? AND uf.followed_id = q.user_id)
    OR EXISTS (
      SELECT 1 FROM question_tags qt
      JOIN tag_follows tf ON tf.tag_id = qt.tag_id AND tf.user_id = ?
      WHERE qt.question_id = q.question_id
    )
  )`;
  const [count] = await safeExecute(
    `SELECT COUNT(*) AS total FROM questions q
     JOIN users u ON u.user_id = q.user_id AND u.account_status = 'active'
     WHERE ${matchClause}`,
    [follower, follower],
  );
  const questions = await safeExecute(
    `SELECT q.question_id AS id, q.question_id AS question_id,
       q.question_hash AS question_hash, q.user_id AS user_id, q.title, q.content,
       q.is_closed AS is_closed, q.created_at AS created_at, q.updated_at AS updated_at,
       u.first_name AS first_name, u.last_name AS last_name,
       COUNT(DISTINCT CASE WHEN a.moderation_status = 'visible' THEN a.answer_id END) AS answer_count,
       GROUP_CONCAT(DISTINCT t.name ORDER BY t.name SEPARATOR ',') AS tags,
       CASE WHEN EXISTS (
         SELECT 1 FROM user_follows uf WHERE uf.follower_id = ? AND uf.followed_id = q.user_id
       ) THEN 0 ELSE 1 END AS personalization_rank
     FROM questions q
     JOIN users u ON u.user_id = q.user_id AND u.account_status = 'active'
     LEFT JOIN answers a ON a.question_id = q.question_id
     LEFT JOIN question_tags qt ON qt.question_id = q.question_id
     LEFT JOIN tags t ON t.tag_id = qt.tag_id
     WHERE ${matchClause}
     GROUP BY q.question_id, q.question_hash, q.user_id, q.title, q.content,
       q.is_closed, q.created_at, q.updated_at, u.first_name, u.last_name
     ORDER BY personalization_rank ASC, q.created_at DESC, q.question_id DESC
     LIMIT ? OFFSET ?`,
    [follower, follower, follower, pagination.limit, pagination.offset],
  );
  const total = Number(count?.total || 0);
  return {
    data: questions,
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
