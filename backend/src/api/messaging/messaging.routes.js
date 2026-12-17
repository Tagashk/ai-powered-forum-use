import express from "express";
import { body, param, query } from "express-validator";
import { authenticateUser } from "../../middleware/authentication.js";
import { validationErrorHandler } from "../../middleware/validation-handler.js";
import { createChatRateLimiter } from "../chat/chat.rateLimit.js";
import * as service from "./messaging.service.js";

const router = express.Router();
const writeLimit = createChatRateLimiter({ limit: 60, windowMs: 60_000 });
const id = (name, max = Number.MAX_SAFE_INTEGER) =>
  param(name)
    .isInt({ min: 1, max })
    .withMessage(`${name} must be a positive integer`);
const pagination = [
  query("page")
    .optional()
    .isInt({ min: 1, max: 100000 })
    .withMessage("Invalid page"),
  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("Invalid limit"),
];
const content = body("content")
  .isString()
  .bail()
  .custom((value) => value.trim().length > 0 && [...value].length <= 4000)
  .withMessage("Content must contain 1 to 4000 characters");
const options = (req) => ({
  page: Number(req.query.page || 1),
  limit: Number(req.query.limit || 25),
});
// Prevent SQL errors and driver details from escaping or being logged.
const handler =
  (action, status = 200, list = false) =>
  async (req, res, next) => {
    try {
      const result = await action(req);
      res
        .status(status)
        .json(
          list ? { success: true, ...result } : { success: true, data: result },
        );
    } catch (error) {
      if (error.statusCode && error.statusCode < 500) return next(error);
      return next(
        Object.assign(new Error("Messaging is temporarily unavailable"), {
          statusCode: 503,
        }),
      );
    }
  };

router.use(authenticateUser);
router.post(
  "/conversations",
  writeLimit,
  body("userId")
    .isInt({ min: 1, max: 2147483647 })
    .withMessage("Invalid userId"),
  validationErrorHandler,
  handler((req) => service.createConversation(req.user.id, req.body.userId)),
);
router.get(
  "/conversations",
  pagination,
  query("search")
    .optional()
    .isString()
    .bail()
    .isLength({ max: 100 })
    .withMessage("Search must be at most 100 characters"),
  validationErrorHandler,
  handler(
    (req) =>
      service.listConversations(req.user.id, {
        ...options(req),
        search: req.query.search || "",
      }),
    200,
    true,
  ),
);
router.get(
  "/conversations/:id",
  id("id"),
  validationErrorHandler,
  handler((req) => service.getConversation(req.user.id, req.params.id)),
);
router.get(
  "/conversations/:id/messages",
  id("id"),
  query("before")
    .optional()
    .isInt({ min: 1, max: Number.MAX_SAFE_INTEGER })
    .withMessage("Invalid before"),
  pagination,
  validationErrorHandler,
  handler(
    (req) =>
      service.listMessages(req.user.id, req.params.id, {
        before: req.query.before || null,
        limit: options(req).limit,
      }),
    200,
    true,
  ),
);
router.post(
  "/conversations/:id/messages",
  writeLimit,
  id("id"),
  content,
  validationErrorHandler,
  handler(
    (req) => service.sendMessage(req.user.id, req.params.id, req.body.content),
    201,
  ),
);
router.patch(
  "/conversations/:id/read",
  writeLimit,
  id("id"),
  validationErrorHandler,
  handler((req) => service.markRead(req.user.id, req.params.id)),
);
router.post(
  "/block/:userId",
  writeLimit,
  id("userId", 2147483647),
  validationErrorHandler,
  handler((req) => service.setBlock(req.user.id, req.params.userId, true)),
);
router.delete(
  "/block/:userId",
  writeLimit,
  id("userId", 2147483647),
  validationErrorHandler,
  handler((req) => service.setBlock(req.user.id, req.params.userId, false)),
);
router.get(
  "/blocked-users",
  pagination,
  validationErrorHandler,
  handler((req) => service.listBlocked(req.user.id, options(req)), 200, true),
);
router.get(
  "/unread-count",
  handler((req) => service.unreadCount(req.user.id)),
);
router.patch(
  "/:messageId",
  writeLimit,
  id("messageId"),
  content,
  validationErrorHandler,
  handler((req) =>
    service.changeMessage(req.user.id, req.params.messageId, req.body.content),
  ),
);
router.delete(
  "/:messageId",
  writeLimit,
  id("messageId"),
  validationErrorHandler,
  handler((req) =>
    service.changeMessage(req.user.id, req.params.messageId, null, true),
  ),
);

export default router;
