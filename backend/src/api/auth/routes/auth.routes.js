import express from "express";
import {
  registerController,
  loginController,
  getCurrentUserController,
  verifyEmailController,
  resendVerificationController,
  requestPasswordResetController,
  resetPasswordController,
} from "../controller/auth.controller.js";
import {
  registerValidation,
  loginValidation,
} from "../validations/auth.validation.js";
import { authenticateUser } from "../../../middleware/authentication.js";
import { body } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";
import {
  loginIpLimit,
  loginEmailLimit,
  registerIpLimit,
  emailSendIpLimit,
  emailSendAddressLimit,
  tokenIpLimit,
} from "../auth.rateLimit.js";

const router = express.Router();

/**
 * @route POST /api/auth/register
 * @desc Register a new user
 * @access Public
 */
router.post("/register", registerIpLimit, registerValidation, registerController);

/**
 * @route POST /api/auth/login
 * @desc Authenticate user and get token
 * @access Public
 */
router.post(
  "/login",
  loginIpLimit,
  loginValidation,
  loginEmailLimit,
  loginController,
);

/**
 * @route GET /api/auth/current-user
 * @desc Get current logged in user
 * @access Private
 */
router.get("/current-user", authenticateUser, getCurrentUserController);

/**
 * @route GET /api/auth/me
 * @desc Get current logged in user
 * @access Private
 */
router.get("/me", authenticateUser, getCurrentUserController);

/**
 * @route POST /api/auth/verify-email
 * @desc Verify user email
 * @access Public
 */
router.post(
  "/verify-email",
  tokenIpLimit,
  body("token").isString().trim().notEmpty(),
  validationErrorHandler,
  verifyEmailController,
);

/**
 * @route POST /api/auth/resend-verification
 * @desc Resend email verification link
 * @access Public
 */
router.post(
  "/resend-verification",
  emailSendIpLimit,
  body("email").isEmail().normalizeEmail(),
  validationErrorHandler,
  emailSendAddressLimit,
  resendVerificationController,
);

/**
 * @route POST /api/auth/forgot-password
 * @desc Initiate password reset process
 * @access Public
 */
router.post(
  "/forgot-password",
  emailSendIpLimit,
  body("email").isEmail().normalizeEmail(),
  validationErrorHandler,
  emailSendAddressLimit,
  requestPasswordResetController,
);

/**
 * @route POST /api/auth/reset-password
 * @desc Reset user password
 * @access Public
 */
router.post(
  "/reset-password",
  tokenIpLimit,
  body("token").isString().trim().notEmpty(),
  body("password").isString().isLength({ min: 8, max: 72 }),
  validationErrorHandler,
  resetPasswordController,
);

export default router;
