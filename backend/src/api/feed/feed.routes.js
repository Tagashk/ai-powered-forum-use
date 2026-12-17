import express from "express";
import { query } from "express-validator";
import { authenticateUser } from "../../middleware/authentication.js";
import { validationErrorHandler } from "../../middleware/validation-handler.js";
import { getPersonalizedFeedController } from "./feed.controller.js";

const router = express.Router();
router.use(authenticateUser);
router.get(
  "/",
  query("page").optional().isInt({ min: 1 }),
  query("limit").optional().isInt({ min: 1, max: 100 }),
  validationErrorHandler,
  getPersonalizedFeedController,
);
export default router;
