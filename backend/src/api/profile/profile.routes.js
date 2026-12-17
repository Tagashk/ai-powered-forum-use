import express from "express";
import { authenticateUser } from "../../middleware/authentication.js";
import { validationErrorHandler } from "../../middleware/validation-handler.js";
import { body, param } from "express-validator";
import { avatarUpload, ONLY_IMAGE_MESSAGE } from "./avatar.upload.config.js";
import { BadRequestError } from "../../utils/errors/index.js";
import {
  getProfileController,
  updateProfileController,
  uploadAvatarController,
  removeAvatarController,
  getPublicProfileController,
} from "./profile.controller.js";

const router = express.Router();

const uploadAvatar = (req, res, next) => {
  avatarUpload.single("avatar")(req, res, (error) => {
    if (!error) return next();
    if (error?.code === "LIMIT_FILE_SIZE")
      return next(
        new BadRequestError("Profile picture must be 5 MB or smaller"),
      );
    if (error?.message === ONLY_IMAGE_MESSAGE)
      return next(new BadRequestError(ONLY_IMAGE_MESSAGE));
    return next(new BadRequestError("Unable to process the profile picture"));
  });
};

const updateProfileValidation = [
  body().custom((value) => {
    const allowed = ["firstName", "lastName", "avatarUrl", "bio"];
    if (
      !allowed.some((field) =>
        Object.prototype.hasOwnProperty.call(value || {}, field),
      )
    )
      throw new Error("Provide at least one profile field to update");
    return true;
  }),
  body("firstName")
    .optional()
    .isString()
    .bail()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage("First name must be between 2 and 50 characters"),
  body("lastName")
    .optional()
    .isString()
    .bail()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage("Last name must be between 2 and 50 characters"),
  body("avatarUrl")
    .optional({ values: "null" })
    .custom((value) => {
      if (value === null || value === "") return true;
      if (typeof value !== "string" || value.length > 2048) return false;
      try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    })
    .withMessage("Avatar must be a valid HTTP or HTTPS URL"),
  body("bio")
    .optional({ values: "null" })
    .isLength({ max: 500 })
    .withMessage("Bio must be 500 characters or fewer"),
  validationErrorHandler,
];

router.get("/", authenticateUser, getProfileController);
router.get(
  "/:userId/public",
  param("userId").isInt({ min: 1, max: 2147483647 }),
  validationErrorHandler,
  getPublicProfileController,
);
router.patch(
  "/",
  authenticateUser,
  updateProfileValidation,
  updateProfileController,
);
router.post("/avatar", authenticateUser, uploadAvatar, uploadAvatarController);
router.delete("/avatar", authenticateUser, removeAvatarController);

export default router;
