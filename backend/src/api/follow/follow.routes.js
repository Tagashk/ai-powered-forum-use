import express from "express";
import { param } from "express-validator";
import { authenticateUser } from "../../middleware/authentication.js";
import { validationErrorHandler } from "../../middleware/validation-handler.js";
import {
  followDeveloperController,
  followTagController,
  getFollowSettingsController,
  unfollowDeveloperController,
  unfollowTagController,
} from "./follow.controller.js";

const router = express.Router();
const idParam = (key) =>
  param(key).isInt({ min: 1 }).withMessage(`${key} must be a positive integer`);
router.use(authenticateUser);
router.get("/", getFollowSettingsController);
router.put(
  "/tags/:tagId",
  idParam("tagId"),
  validationErrorHandler,
  followTagController,
);
router.delete(
  "/tags/:tagId",
  idParam("tagId"),
  validationErrorHandler,
  unfollowTagController,
);
router.put(
  "/users/:userId",
  idParam("userId"),
  validationErrorHandler,
  followDeveloperController,
);
router.delete(
  "/users/:userId",
  idParam("userId"),
  validationErrorHandler,
  unfollowDeveloperController,
);
export default router;
