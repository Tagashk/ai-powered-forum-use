import express from "express";

import { authenticateUser } from "../../../middleware/authentication.js";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

import {
  deleteChatSessionController,
  generateChatReplyController,
  getChatSessionMessagesController,
  listChatSessionsController,
  updateChatSessionController,
} from "../controller/chat.controller.js";
import {
  chatSessionIdValidation,
  generateChatReplyValidation,
  listChatSessionsValidation,
  updateChatSessionValidation,
} from "../validation/chat.validation.js";
import { chatRateLimit } from "../chat.rateLimit.js";

const router = express.Router();

router.use(authenticateUser);

// POST /api/chat
router.post(
  "/",
  generateChatReplyValidation,
  validationErrorHandler,
  chatRateLimit,
  generateChatReplyController,
);

// GET /api/chat/sessions
router.get(
  "/sessions",
  listChatSessionsValidation,
  validationErrorHandler,
  listChatSessionsController,
);

// GET /api/chat/sessions/:sessionId/messages
router.get(
  "/sessions/:sessionId/messages",
  chatSessionIdValidation,
  validationErrorHandler,
  getChatSessionMessagesController,
);

// PATCH /api/chat/sessions/:sessionId
router.patch(
  "/sessions/:sessionId",
  updateChatSessionValidation,
  validationErrorHandler,
  updateChatSessionController,
);

// DELETE /api/chat/sessions/:sessionId
router.delete(
  "/sessions/:sessionId",
  chatSessionIdValidation,
  validationErrorHandler,
  deleteChatSessionController,
);

export default router;
