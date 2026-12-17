import { StatusCodes } from "http-status-codes";
import {
  registerService,
  loginService,
  getCurrentUserService,
  verifyEmailService,
  resendVerificationService,
  requestPasswordResetService,
  resetPasswordService,
} from "../service/auth.service.js";

/**
 * Handles user registration requests.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const registerController = async (req, res, next) => {
  try {
    const { firstName, lastName, email, password } = req.body;

    const newUser = await registerService({
      firstName,
      lastName,
      email,
      password,
    });

    res.status(StatusCodes.CREATED).json({
      success: true,
      message: "User registered successfully.",
      user: newUser,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles user login requests.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const loginController = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const authResult = await loginService({ email, password });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Login successful.",
      user: authResult.user,
      token: authResult.token,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles requests to get the current logged-in user.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const getCurrentUserController = async (req, res, next) => {
  try {
    const user = await getCurrentUserService(req.user.id);
    res.status(StatusCodes.OK).json({ success: true, user });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles email verification requests.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const verifyEmailController = async (req, res, next) => {
  try {
    await verifyEmailService({ token: req.body.token });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Email verified successfully.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles requests to resend the verification email.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const resendVerificationController = async (req, res, next) => {
  try {
    await resendVerificationService({ email: req.body.email });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "If the account needs verification, a new link will be sent.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles password reset requests.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const requestPasswordResetController = async (req, res, next) => {
  try {
    await requestPasswordResetService({ email: req.body.email });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "If an account exists, a password reset link will be sent.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles password reset confirmation.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const resetPasswordController = async (req, res, next) => {
  try {
    await resetPasswordService({
      token: req.body.token,
      password: req.body.password,
    });

    res.status(StatusCodes.OK).json({
      success: true,
      message: "Password reset successfully.",
    });
  } catch (error) {
    next(error);
  }
};
