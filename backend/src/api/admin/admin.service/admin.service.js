import { db, safeExecute } from "../../../../db/config.js";
import { BadRequestError, NotFoundError } from "../../../utils/errors/index.js";

const REPORT_STATUSES = ["pending", "resolved", "dismissed"];
const REPORT_ACTIONS = ["none", "hide", "delete", "suspend", "ban"];
const ACCOUNT_STATES = ["active", "suspended", "banned"];
const QUESTION_ACTIONS = ["visible", "hidden", "deleted"];

const isSchemaCompatError = (error) =>
  ["ER_BAD_FIELD_ERROR", "ER_NO_SUCH_TABLE"].includes(error?.code) ||
  /Unknown column|doesn't exist/i.test(error?.message || "");

const parsePositiveInt = (value, fieldName) => {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new BadRequestError(`${fieldName} must be a positive integer`);
  }
  return parsed;
};

const normalizeReportAction = (action) => {
  const normalized = String(action || "none").toLowerCase();
  if (!REPORT_ACTIONS.includes(normalized)) {
    throw new BadRequestError("Invalid moderation action");
  }
  return normalized;
};

const writeAuditLog = async ({
  actorId,
  targetType,
  targetId,
  actionType,
  reportId = null,
  note = null,
  metadata = null,
  execute = safeExecute,
  strict = false,
}) => {
  try {
    await execute(
      `INSERT INTO moderation_audit_logs
        (actor_id, target_type, target_id, action_type, report_id, note, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        actorId,
        targetType,
        Number(targetId),
        actionType,
        reportId,
        note ? String(note).trim().slice(0, 500) : null,
        metadata ? JSON.stringify(metadata) : null,
      ],
    );
  } catch (error) {
    if (strict || !isSchemaCompatError(error)) {
      throw error;
    }
  }
};

const ensureQuestionExists = async (questionId, execute = safeExecute) => {
  const rows = await execute(
    `SELECT question_id FROM questions WHERE question_id = ? LIMIT 1`,
    [questionId],
  );

  if (!rows.length) {
    throw new NotFoundError("Question not found");
  }
};

const ensureAnswerExists = async (answerId, execute = safeExecute) => {
  const rows = await execute(
    `SELECT answer_id FROM answers WHERE answer_id = ? LIMIT 1`,
    [answerId],
  );

  if (!rows.length) {
    throw new NotFoundError("Answer not found");
  }
};

const updateQuestionModeration = async ({
  questionId,
  status,
  actorId,
  note = null,
  reportId = null,
  execute = safeExecute,
}) => {
  await ensureQuestionExists(questionId, execute);

  await execute(
    `UPDATE questions
     SET moderation_status = ?, moderated_by = ?, moderated_at = CURRENT_TIMESTAMP
     WHERE question_id = ?`,
    [status, actorId, questionId],
  );

  await writeAuditLog({
    actorId,
    targetType: "question",
    targetId: questionId,
    actionType: `question_${status}`,
    reportId,
    note,
    metadata: { moderationStatus: status },
    execute,
  });
};

const updateAnswerModeration = async ({
  answerId,
  status,
  actorId,
  note = null,
  reportId = null,
  execute = safeExecute,
}) => {
  await ensureAnswerExists(answerId, execute);

  await execute(
    `UPDATE answers
     SET moderation_status = ?, moderated_by = ?, moderated_at = CURRENT_TIMESTAMP
     WHERE answer_id = ?`,
    [status, actorId, answerId],
  );

  await writeAuditLog({
    actorId,
    targetType: "answer",
    targetId: answerId,
    actionType: `answer_${status}`,
    reportId,
    note,
    metadata: { moderationStatus: status },
    execute,
  });
};

const applyUserAccountStateUpdate = async ({
  userId,
  state,
  reason,
  suspensionDays,
  actorId,
  reportId = null,
  execute = safeExecute,
}) => {
  const parsedUserId = parsePositiveInt(userId, "User ID");
  const normalizedState = String(state || "").toLowerCase();

  if (!ACCOUNT_STATES.includes(normalizedState)) {
    throw new BadRequestError("Invalid account state");
  }

  if (parsedUserId === Number(actorId) && normalizedState !== "active") {
    throw new BadRequestError("You cannot suspend or ban your own account");
  }

  const rows = await execute(
    `SELECT user_id, role, account_status FROM users WHERE user_id = ? LIMIT 1`,
    [parsedUserId],
  );

  if (!rows.length) {
    throw new NotFoundError("User not found");
  }

  const parsedSuspensionDays =
    suspensionDays === undefined || suspensionDays === null
      ? null
      : Number(suspensionDays);

  let suspendedUntil = null;
  let normalizedReason =
    typeof reason === "string" && reason.trim()
      ? reason.trim().slice(0, 255)
      : null;

  if (normalizedState === "suspended") {
    if (!Number.isInteger(parsedSuspensionDays) || parsedSuspensionDays < 1) {
      throw new BadRequestError("Suspension days must be a positive integer");
    }

    suspendedUntil = new Date(
      Date.now() + parsedSuspensionDays * 24 * 60 * 60 * 1000,
    );
  }

  if (normalizedState === "active") {
    normalizedReason = null;
  }

  await execute(
    `UPDATE users
     SET account_status = ?, suspended_until = ?, suspension_reason = ?
     WHERE user_id = ?`,
    [normalizedState, suspendedUntil, normalizedReason, parsedUserId],
  );

  await writeAuditLog({
    actorId,
    targetType: "user",
    targetId: parsedUserId,
    actionType: `account_${normalizedState}`,
    reportId,
    note: normalizedReason,
    metadata: {
      suspensionDays: parsedSuspensionDays || null,
      suspendedUntil,
    },
    execute,
  });

  return {
    userId: parsedUserId,
    accountStatus: normalizedState,
    suspendedUntil,
    reason: normalizedReason,
  };
};

export const getAdminOverviewService = async () => {
  const safeCount = async (sql, params = []) => {
    try {
      const rows = await safeExecute(sql, params);
      return Number(rows?.[0]?.total || 0);
    } catch (error) {
      if (!isSchemaCompatError(error)) {
        throw error;
      }
      return 0;
    }
  };

  let suspendedUserCount = await safeCount(
    `SELECT COUNT(*) AS total FROM users WHERE account_status = 'suspended'`,
  );
  let bannedUserCount = await safeCount(
    `SELECT COUNT(*) AS total FROM users WHERE account_status = 'banned'`,
  );

  if (suspendedUserCount === 0 && bannedUserCount === 0) {
    const usersTableCount = await safeCount(
      `SELECT COUNT(*) AS total
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'users'
         AND COLUMN_NAME = 'account_status'`,
    );

    if (usersTableCount === 0) {
      suspendedUserCount = 0;
      bannedUserCount = 0;
    }
  }

  const counts = {
    user_count: await safeCount(`SELECT COUNT(*) AS total FROM users`),
    suspended_user_count: suspendedUserCount,
    banned_user_count: bannedUserCount,
    question_count: await safeCount(`SELECT COUNT(*) AS total FROM questions`),
    answer_count: await safeCount(`SELECT COUNT(*) AS total FROM answers`),
    document_count: await safeCount(`SELECT COUNT(*) AS total FROM documents`),
    admin_count: await safeCount(
      `SELECT COUNT(*) AS total FROM users WHERE role = 'admin'`,
    ),
    pending_report_count: await safeCount(
      `SELECT COUNT(*) AS total FROM reports WHERE status = 'pending'`,
    ),
  };

  const recentUsers = await safeExecute(
    `SELECT user_id, first_name, last_name, role, created_at
     FROM users ORDER BY created_at DESC LIMIT 8`,
    [],
  );

  const unanswered = await safeExecute(
    `SELECT COUNT(*) AS unanswered_count
     FROM questions q
     LEFT JOIN answers a ON a.question_id = q.question_id
     GROUP BY q.question_id
     HAVING COUNT(a.answer_id) = 0`,
    [],
  );

  return {
    counts,
    recentUsers,
    unansweredCount: unanswered.length,
  };
};

export const listAdminUsersService = async () => {
  try {
    return await safeExecute(
      `SELECT
         user_id,
         first_name,
         last_name,
         email,
         role,
         account_status,
         suspended_until,
         suspension_reason,
         created_at,
         updated_at
       FROM users ORDER BY created_at DESC`,
      [],
    );
  } catch (error) {
    if (!isSchemaCompatError(error)) {
      throw error;
    }

    return safeExecute(
      `SELECT
         user_id,
         first_name,
         last_name,
         email,
         role,
         'active' AS account_status,
         NULL AS suspended_until,
         NULL AS suspension_reason,
         created_at,
         updated_at
       FROM users ORDER BY created_at DESC`,
      [],
    );
  }
};

export const updateAdminUserRoleService = async ({
  userId,
  role,
  actingAdminId,
}) => {
  const parsedId = Number(userId);
  if (!Number.isInteger(parsedId) || parsedId < 1)
    throw new BadRequestError("A valid user ID is required");
  if (!["user", "moderator", "admin"].includes(role))
    throw new BadRequestError("Invalid role");

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [targetRows] = await connection.execute(
      "SELECT role, account_status FROM users WHERE user_id=? LIMIT 1 FOR UPDATE",
      [parsedId],
    );
    if (!targetRows.length) throw new NotFoundError("User not found");

    const [actorRows] = await connection.execute(
      "SELECT role, account_status FROM users WHERE user_id=? LIMIT 1",
      [Number(actingAdminId)],
    );
    const actor = actorRows[0];
    if (actor?.role !== "admin" || actor.account_status !== "active") {
      throw new BadRequestError(
        "Only an active administrator can change user roles",
      );
    }

    const target = targetRows[0];
    if (target.role === role)
      throw new BadRequestError(`User is already ${role}`);

    if (
      target.role === "admin" &&
      role !== "admin" &&
      target.account_status === "active"
    ) {
      const [activeAdmins] = await connection.execute(
        "SELECT COUNT(*) AS total FROM users WHERE role='admin' AND account_status='active' FOR UPDATE",
        [],
      );
      if (Number(activeAdmins[0]?.total || 0) <= 1) {
        throw new BadRequestError(
          "Cannot demote the final active administrator",
        );
      }
    }

    await connection.execute("UPDATE users SET role=? WHERE user_id=?", [
      role,
      parsedId,
    ]);
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }

  await writeAuditLog({
    actorId: Number(actingAdminId),
    targetType: "role",
    targetId: parsedId,
    actionType: "role_change",
    metadata: { role },
  });
  return { userId: parsedId, role };
};

export const updateAdminUserAccountStateService = async ({
  userId,
  actingAdminId,
  state,
  reason,
  suspensionDays,
}) => {
  return applyUserAccountStateUpdate({
    userId,
    actorId: Number(actingAdminId),
    state,
    reason,
    suspensionDays,
  });
};

export const deleteAdminQuestionService = async (questionId) => {
  const parsedQuestionId = parsePositiveInt(questionId, "Question ID");
  await ensureQuestionExists(parsedQuestionId);
  await safeExecute(
    `UPDATE questions
     SET moderation_status = 'deleted', moderated_at = CURRENT_TIMESTAMP
     WHERE question_id = ?`,
    [parsedQuestionId],
  );
  return { questionId: Number(questionId), deleted: true };
};

export const deleteAdminAnswerService = async (answerId) => {
  const parsedAnswerId = parsePositiveInt(answerId, "Answer ID");
  await ensureAnswerExists(parsedAnswerId);
  await safeExecute(
    `UPDATE answers
     SET moderation_status = 'deleted', moderated_at = CURRENT_TIMESTAMP
     WHERE answer_id = ?`,
    [parsedAnswerId],
  );
  return { answerId: Number(answerId), deleted: true };
};

export const moderateQuestionService = async ({
  questionId,
  action,
  actorId,
  note,
}) => {
  const parsedQuestionId = parsePositiveInt(questionId, "Question ID");
  const status = String(action || "").toLowerCase();

  if (!QUESTION_ACTIONS.includes(status)) {
    throw new BadRequestError("Question moderation action is invalid");
  }

  await updateQuestionModeration({
    questionId: parsedQuestionId,
    status,
    actorId: Number(actorId),
    note,
  });

  return {
    questionId: parsedQuestionId,
    moderationStatus: status,
  };
};

export const moderateAnswerService = async ({
  answerId,
  action,
  actorId,
  note,
}) => {
  const parsedAnswerId = parsePositiveInt(answerId, "Answer ID");
  const status = String(action || "").toLowerCase();

  if (!QUESTION_ACTIONS.includes(status)) {
    throw new BadRequestError("Answer moderation action is invalid");
  }

  await updateAnswerModeration({
    answerId: parsedAnswerId,
    status,
    actorId: Number(actorId),
    note,
  });

  return {
    answerId: parsedAnswerId,
    moderationStatus: status,
  };
};

export const listAdminQuestionsService = async () => {
  try {
    return await safeExecute(
      `SELECT q.question_id, q.question_hash, q.title, q.content, q.created_at,
              q.moderation_status, q.moderated_at,
              u.user_id, u.first_name, u.last_name,
              COUNT(a.answer_id) AS answer_count
       FROM questions q
       INNER JOIN users u ON u.user_id = q.user_id
       LEFT JOIN answers a ON a.question_id = q.question_id
       GROUP BY q.question_id, q.question_hash, q.title, q.content, q.created_at,
                q.moderation_status, q.moderated_at,
                u.user_id, u.first_name, u.last_name
       ORDER BY q.created_at DESC`,
      [],
    );
  } catch (error) {
    if (!isSchemaCompatError(error)) {
      throw error;
    }

    return safeExecute(
      `SELECT q.question_id, q.question_hash, q.title, q.content, q.created_at,
              'visible' AS moderation_status, NULL AS moderated_at,
              u.user_id, u.first_name, u.last_name,
              COUNT(a.answer_id) AS answer_count
       FROM questions q
       INNER JOIN users u ON u.user_id = q.user_id
       LEFT JOIN answers a ON a.question_id = q.question_id
       GROUP BY q.question_id, q.question_hash, q.title, q.content, q.created_at,
                u.user_id, u.first_name, u.last_name
       ORDER BY q.created_at DESC`,
      [],
    );
  }
};

export const listAdminAnswersService = async () => {
  try {
    return await safeExecute(
      `SELECT a.answer_id, a.question_id, a.content, a.created_at,
              a.moderation_status, a.moderated_at,
              u.user_id, u.first_name, u.last_name,
              q.question_hash, q.title AS question_title
       FROM answers a
       INNER JOIN users u ON u.user_id = a.user_id
       INNER JOIN questions q ON q.question_id = a.question_id
       ORDER BY a.created_at DESC`,
      [],
    );
  } catch (error) {
    if (!isSchemaCompatError(error)) {
      throw error;
    }

    return safeExecute(
      `SELECT a.answer_id, a.question_id, a.content, a.created_at,
              'visible' AS moderation_status, NULL AS moderated_at,
              u.user_id, u.first_name, u.last_name,
              q.question_hash, q.title AS question_title
       FROM answers a
       INNER JOIN users u ON u.user_id = a.user_id
       INNER JOIN questions q ON q.question_id = a.question_id
       ORDER BY a.created_at DESC`,
      [],
    );
  }
};

export const listAdminDocumentsService = async () => {
  return safeExecute(
    `SELECT d.document_id, d.title, d.mime_type, d.byte_size, d.status,
            d.error_message, d.created_at, d.updated_at,
            u.user_id, u.first_name, u.last_name
     FROM documents d
     INNER JOIN users u ON u.user_id = d.user_id
     ORDER BY d.created_at DESC`,
    [],
  );
};

export const listAdminReportsService = async ({
  status,
  targetType,
  reason,
} = {}) => {
  const filters = [];
  const params = [];

  if (status) {
    if (!REPORT_STATUSES.includes(String(status))) {
      throw new BadRequestError("Invalid report status filter");
    }
    filters.push("r.status = ?");
    params.push(String(status));
  }

  if (targetType) {
    if (
      !["question", "answer", "user", "private_message"].includes(
        String(targetType),
      )
    ) {
      throw new BadRequestError("Invalid report target type filter");
    }
    filters.push("r.target_type = ?");
    params.push(String(targetType));
  }

  if (reason) {
    filters.push("r.reason = ?");
    params.push(String(reason));
  }

  const whereClause = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const query = (
    evidenceColumn,
  ) => `SELECT r.report_id, r.target_type, r.target_id, r.reason, r.description,
            r.status, r.created_at, r.resolved_at,
            r.resolution_action, r.resolution_note,
            ${evidenceColumn} AS has_private_evidence,
            reporter.user_id AS reporter_id,
            reporter.first_name AS reporter_first_name,
            reporter.last_name AS reporter_last_name,
            resolver.user_id AS resolver_id,
            resolver.first_name AS resolver_first_name,
            resolver.last_name AS resolver_last_name
     FROM reports r
     INNER JOIN users reporter ON reporter.user_id = r.reporter_id
     LEFT JOIN users resolver ON resolver.user_id = r.resolved_by
     ${whereClause}
     ORDER BY
       CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
       r.created_at DESC`;
  try {
    return await safeExecute(
      query(
        "EXISTS (SELECT 1 FROM private_message_report_evidence e WHERE e.report_id = r.report_id)",
      ),
      params,
    );
  } catch (error) {
    if (
      error?.code !== "ER_NO_SUCH_TABLE" ||
      !String(error.message).includes("private_message_report_evidence")
    )
      throw error;
    return safeExecute(query("0"), params);
  }
};

export const getPrivateReportEvidenceService = async ({
  reportId,
  actorId,
}) => {
  const parsedReportId = parsePositiveInt(reportId, "Report ID");
  const parsedActorId = parsePositiveInt(actorId, "Actor ID");
  const connection = await db.getConnection();
  const execute = async (sql, params) =>
    (await connection.execute(sql, params))[0];
  try {
    await connection.beginTransaction();
    const rows = await execute(
      `SELECT e.conversation_id, e.message_id, e.context_json, e.captured_at
       FROM private_message_report_evidence e
       INNER JOIN reports r ON r.report_id = e.report_id
       WHERE e.report_id = ? AND r.target_type IN ('user', 'private_message') LIMIT 1`,
      [parsedReportId],
    );
    if (!rows.length) throw new NotFoundError("Private evidence not found");
    const context =
      typeof rows[0].context_json === "string"
        ? JSON.parse(rows[0].context_json)
        : rows[0].context_json;
    await writeAuditLog({
      actorId: parsedActorId,
      targetType: "report",
      targetId: parsedReportId,
      reportId: parsedReportId,
      actionType: "private_evidence_viewed",
      execute,
      strict: true,
    });
    await connection.commit();
    return {
      conversationId: rows[0].conversation_id,
      messageId: rows[0].message_id,
      capturedAt: rows[0].captured_at,
      context,
    };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
};

export const resolveAdminReportService = async ({
  reportId,
  status,
  action,
  note,
  suspensionDays,
  actorId,
}) => {
  const parsedReportId = parsePositiveInt(reportId, "Report ID");
  const parsedActorId = parsePositiveInt(actorId, "Actor ID");

  if (!["resolved", "dismissed"].includes(status)) {
    throw new BadRequestError("Status must be resolved or dismissed");
  }

  const normalizedAction = normalizeReportAction(action);

  if (status === "dismissed" && normalizedAction !== "none") {
    throw new BadRequestError(
      "Dismissed reports cannot have moderation action",
    );
  }

  const normalizedNote =
    typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();
    const execute = async (sql, params) =>
      (await connection.execute(sql, params))[0];
    const rows = await execute(
      `SELECT report_id, target_type, target_id, status
       FROM reports WHERE report_id = ? LIMIT 1 FOR UPDATE`,
      [parsedReportId],
    );
    if (!rows.length) throw new NotFoundError("Report not found");
    const report = rows[0];
    if (report.status !== "pending")
      throw new BadRequestError("Report has already been reviewed");

    if (status === "resolved") {
      const allowed = {
        question: ["hide", "delete"],
        answer: ["hide", "delete"],
        user: ["suspend", "ban"],
        private_message: ["none"],
      };
      if (!allowed[report.target_type]?.includes(normalizedAction)) {
        throw new BadRequestError("Invalid action for report target");
      }
    }

    if (status === "resolved") {
      if (["hide", "delete"].includes(normalizedAction)) {
        if (report.target_type === "question") {
          await updateQuestionModeration({
            questionId: report.target_id,
            status: normalizedAction === "hide" ? "hidden" : "deleted",
            actorId: parsedActorId,
            note: normalizedNote,
            reportId: parsedReportId,
            execute,
          });
        } else if (report.target_type === "answer") {
          await updateAnswerModeration({
            answerId: report.target_id,
            status: normalizedAction === "hide" ? "hidden" : "deleted",
            actorId: parsedActorId,
            note: normalizedNote,
            reportId: parsedReportId,
            execute,
          });
        }
      } else if (normalizedAction === "suspend" || normalizedAction === "ban") {
        const userId = report.target_id;

        await applyUserAccountStateUpdate({
          userId,
          actorId: parsedActorId,
          state: normalizedAction === "suspend" ? "suspended" : "banned",
          reason: normalizedNote,
          suspensionDays:
            normalizedAction === "suspend" ? (suspensionDays ?? 7) : null,
          reportId: parsedReportId,
          execute,
        });
      }
    }

    await execute(
      `UPDATE reports
       SET status = ?, resolved_at = CURRENT_TIMESTAMP, resolved_by = ?, resolution_action = ?, resolution_note = ?
       WHERE report_id = ?`,
      [status, parsedActorId, normalizedAction, normalizedNote, parsedReportId],
    );

    await writeAuditLog({
      actorId: parsedActorId,
      targetType: "report",
      targetId: parsedReportId,
      actionType: `report_${status}`,
      execute,
      metadata: {
        action: normalizedAction,
        targetType: report.target_type,
        targetId: report.target_id,
      },
    });

    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }

  return {
    reportId: parsedReportId,
    status,
    action: normalizedAction,
  };
};

export const listModerationAuditLogsService = async ({
  limit = 50,
  targetType = null,
} = {}) => {
  const parsedLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const allowedTypes = new Set([
    "question",
    "answer",
    "user",
    "role",
    "report",
  ]);
  const normalizedTargetType =
    targetType && allowedTypes.has(String(targetType))
      ? String(targetType)
      : null;

  try {
    const sql = normalizedTargetType
      ? `SELECT log_id, actor_id, target_type, target_id, action_type,
                report_id, note, metadata, created_at
         FROM moderation_audit_logs
         WHERE target_type = ?
         ORDER BY created_at DESC
         LIMIT ?`
      : `SELECT log_id, actor_id, target_type, target_id, action_type,
                report_id, note, metadata, created_at
         FROM moderation_audit_logs
         ORDER BY created_at DESC
         LIMIT ?`;
    const rows = await safeExecute(
      sql,
      normalizedTargetType
        ? [normalizedTargetType, parsedLimit]
        : [parsedLimit],
    );
    return rows;
  } catch (error) {
    if (isSchemaCompatError(error)) return [];
    throw error;
  }
};

export const getAdminUserDetailService = async ({ userId } = {}) => {
  const parsedId = parsePositiveInt(userId, "User ID");

  let users;
  try {
    users = await safeExecute(
      `SELECT user_id, first_name, last_name, email, role, account_status,
              suspended_until, suspension_reason, created_at, updated_at
       FROM users WHERE user_id = ? LIMIT 1`,
      [parsedId],
    );
  } catch (error) {
    if (!isSchemaCompatError(error)) throw error;
    users = await safeExecute(
      `SELECT user_id, first_name, last_name, email, role,
              'active' AS account_status, NULL AS suspended_until,
              NULL AS suspension_reason, created_at, updated_at
       FROM users WHERE user_id = ? LIMIT 1`,
      [parsedId],
    );
  }

  if (!users.length) throw new NotFoundError("User not found");

  const [questions, answers, reports] = await Promise.all([
    safeExecute(
      `SELECT question_id, question_hash, title, content, moderation_status, created_at
       FROM questions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
      [parsedId],
    ).catch(() => []),
    safeExecute(
      `SELECT answer_id, question_id, content, moderation_status, created_at
       FROM answers WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
      [parsedId],
    ).catch(() => []),
    safeExecute(
      `SELECT report_id, target_type, target_id, reason, status, created_at
       FROM reports WHERE reporter_id = ? OR (target_type = 'user' AND target_id = ?)
       ORDER BY created_at DESC LIMIT 20`,
      [parsedId, parsedId],
    ).catch(() => []),
  ]);

  return {
    user: users[0],
    questions,
    answers,
    reports,
  };
};
