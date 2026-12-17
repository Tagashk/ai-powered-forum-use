import express from "express";
import { authenticateUser } from "../../middleware/authentication.js";
import { createChatRateLimiter } from "../chat/chat.rateLimit.js";
import {
  createReportController,
  listMyReportsController,
} from "./report.controller.js";

const router = express.Router();
const reportCreateLimit = createChatRateLimiter({
  limit: 10,
  windowMs: 10 * 60 * 1000,
  message: (seconds) =>
    `You are submitting reports too quickly. Please wait ${seconds} seconds and try again.`,
});
router.use(authenticateUser);
router.post("/", reportCreateLimit, createReportController);
router.get("/mine", listMyReportsController);

export default router;
