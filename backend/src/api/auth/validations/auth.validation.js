import { body } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

export const registerValidation = [
  body("firstName")
    .notEmpty()
    .withMessage("First name is required")
    .isString()
    .withMessage("First name must be a string")
    .bail()
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage("First name must be between 3 and 50 characters long"),
  body("lastName")
    .notEmpty()
    .withMessage("Last name is required")
    .isString()
    .withMessage("Last name must be a string")
    .bail()
    .trim()
    .isLength({ min: 3, max: 50 })
    .withMessage("Last name must be between 3 and 50 characters long"),
  body("email")
    .notEmpty()
    .withMessage("Email is required")
    .isEmail()
    .withMessage("A valid email address is required")
    .normalizeEmail(),
  body("password")
    .notEmpty()
    .withMessage("Password is required")
    .isString()
    .withMessage("Password must be a string")
    .isLength({ min: 8, max: 72 })
    .withMessage("Password must be between 8 and 72 characters long"),

  validationErrorHandler,
];

export const loginValidation = [
  body("email")
    .notEmpty()
    .withMessage("Email is required")
    .isEmail()
    .withMessage("A valid email address is required")
    .normalizeEmail(),
  body("password").notEmpty().withMessage("Password is required"),

  validationErrorHandler,
];
