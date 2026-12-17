import express from "express";
import { safeExecute } from "../../../db/config.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../../utils/errors/index.js";
import { updateQuestionService } from "../question/service/question.service.js";
import { updateAnswerService } from "../answer/service/answer.service.js";

const positiveId = (value, label) => {
  if (
    !/^[1-9]\d*$/.test(String(value)) ||
    !Number.isSafeInteger(Number(value))
  ) {
    throw new BadRequestError(`${label} must be a positive integer`);
  }
  return Number(value);
};

const configs = {
  question: {
    current: `SELECT question_id AS id, user_id, title, content FROM questions
      WHERE question_hash = ? AND moderation_status = 'visible'`,
    list: `SELECT revision_id, editor_id, created_at FROM question_revisions
      WHERE question_id = ? ORDER BY revision_id DESC LIMIT ? OFFSET ?`,
    one: `SELECT revision_id, editor_id, title, content, tags, created_at FROM question_revisions
      WHERE question_id = ? AND revision_id = ?`,
  },
  answer: {
    current: `SELECT a.answer_id AS id, a.user_id, a.content FROM answers a
      JOIN questions q ON q.question_id = a.question_id
      WHERE a.answer_id = ? AND a.moderation_status = 'visible' AND q.moderation_status = 'visible'`,
    list: `SELECT revision_id, editor_id, created_at FROM answer_revisions
      WHERE answer_id = ? ORDER BY revision_id DESC LIMIT ? OFFSET ?`,
    one: `SELECT revision_id, editor_id, content, created_at FROM answer_revisions
      WHERE answer_id = ? AND revision_id = ?`,
  },
};

const parseTags = (revision) =>
  revision && revision.tags != null
    ? {
        ...revision,
        tags:
          typeof revision.tags === "string"
            ? JSON.parse(revision.tags)
            : revision.tags,
      }
    : revision;

export const createRevisionRouter = (type) => {
  const config = configs[type];
  if (!config) throw new Error("Invalid revision type");
  const router = express.Router({ mergeParams: true });
  const target = (req) => {
    if (type === "answer") return positiveId(req.params.answerId, "Answer ID");
    if (!/^[a-f0-9]{16}$/i.test(req.params.questionHash || "")) {
      throw new BadRequestError("Invalid question hash");
    }
    return req.params.questionHash;
  };
  const current = async (req) => {
    const [row] = await safeExecute(config.current, [target(req)]);
    if (!row)
      throw new NotFoundError(
        `${type === "question" ? "Question" : "Answer"} not found`,
      );
    if (Number(row.user_id) !== Number(req.user.id))
      throw new ForbiddenError("Only the author can access revision history");
    if (type === "question") {
      const tags = await safeExecute(
        `SELECT t.name FROM question_tags qt JOIN tags t ON t.tag_id = qt.tag_id
        WHERE qt.question_id = ? ORDER BY t.name`,
        [row.id],
      );
      row.tags = tags.map((tag) => tag.name);
    }
    return row;
  };
  const one = async (id, revisionId) => {
    const [row] = await safeExecute(config.one, [
      id,
      positiveId(revisionId, "Revision ID"),
    ]);
    if (!row) throw new NotFoundError("Revision not found");
    return parseTags(row);
  };
  const handler = (fn) => async (req, res, next) => {
    try {
      res.json({ success: true, data: await fn(req) });
    } catch (error) {
      next(error);
    }
  };
  router.get(
    "/",
    handler(async (req) => {
      const page =
        req.query.page === undefined ? 1 : positiveId(req.query.page, "Page");
      const limit =
        req.query.limit === undefined
          ? 20
          : positiveId(req.query.limit, "Limit");
      if (limit > 100 || page > 10000)
        throw new BadRequestError("Invalid pagination");
      const row = await current(req);
      return safeExecute(config.list, [row.id, limit, (page - 1) * limit]);
    }),
  );
  router.get(
    "/:revisionId/compare",
    handler(async (req) => {
      const row = await current(req);
      const from = await one(row.id, req.params.revisionId);
      const to =
        req.query.to === undefined || req.query.to === "current"
          ? row
          : await one(row.id, req.query.to);
      return { from, to };
    }),
  );
  router.get(
    "/:revisionId",
    handler(async (req) => {
      const row = await current(req);
      return one(row.id, req.params.revisionId);
    }),
  );
  router.post(
    "/:revisionId/restore",
    handler(async (req) => {
      const id = positiveId(req.params.revisionId, "Revision ID");
      const identifier = target(req);
      if (type === "question")
        return updateQuestionService(identifier, req.user.id, {}, id);
      return updateAnswerService(identifier, req.user.id, {}, id);
    }),
  );
  return router;
};
