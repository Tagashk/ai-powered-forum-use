import express from "express";
import { query } from "express-validator";
import { authenticateUser } from "../../middleware/authentication.js";
import { validationErrorHandler } from "../../middleware/validation-handler.js";
import {
  getMyReputationController,
  getReputationLeaderboardController,
} from "./reputation.controller.js";

const router = express.Router();

router.get(
  "/leaderboard",
  query("page").optional().isInt({ min: 1 }),
  query("limit").optional().isInt({ min: 1, max: 100 }),
  validationErrorHandler,
  getReputationLeaderboardController,
);
router.get("/me", authenticateUser, getMyReputationController);

export default router;
