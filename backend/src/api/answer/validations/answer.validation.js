import { body, param, query } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

export const createAnswerValidation = [
  body("questionId")
    .notEmpty()
    .withMessage("Question id is required")
    .isInt({ min: 1 }) //it must be an integer that is not 0
    .withMessage("Question id must be a positive integer")
    .toInt(), //change to integer
  body("content")
    .notEmpty() //content should not be empty
    .withMessage("Answer content is required")
    .isString()
    .withMessage("Answer content must be a string")
    .isLength({ min: 20 })
    .withMessage("Answer content must be at least 20 characters")
    .trim(),
  validationErrorHandler,
];

export const getAnswersValidation = [
  query("questionId")
    .notEmpty()
    .withMessage("questionId is required")
    .isInt({ min: 1 })
    .withMessage("questionId must be a positive integer")
    .toInt(),
  query("sortBy")
    .optional()
    .isIn(["newest", "oldest"])
    .withMessage("sortBy must be one of newest, oldest"),
  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Page must be a positive integer")
    .toInt(),
  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("Limit must be between 1 and 100")
    .toInt(),
  validationErrorHandler,
];

export const updateAnswerValidation = [
  param("answerId").notEmpty().withMessage("Answer ID is required"),
  body("content")
    .notEmpty()
    .withMessage("Answer content cannot be empty for update."),
];

export const answerIdValidation = [
  param("answerId")
    .notEmpty()
    .withMessage("Answer ID is required")
    .isInt()
    .withMessage("Answer ID must be a valid integer"),
  validationErrorHandler,
];

export const voteAnswerValidation = [
  param("answerId")
    .isInt({ min: 1 })
    .withMessage("Answer ID must be a positive integer")
    .toInt(),
  body("vote")
    .isInt()
    .withMessage("Vote must be 1, -1, or 0")
    .isIn([-1, 0, 1])
    .withMessage("Vote must be 1, -1, or 0")
    .toInt(),
  validationErrorHandler,
];

export const acceptedAnswerValidation = [
  param("answerId")
    .isInt({ min: 1 })
    .withMessage("Answer ID must be a positive integer")
    .toInt(),
  body("questionId")
    .isInt({ min: 1 })
    .withMessage("Question ID must be a positive integer")
    .toInt(),
  validationErrorHandler,
];

export const assessAnswerFitValidation = [
  body("questionHash")
    .trim()
    .matches(/^[a-f0-9]{16}$/i)
    .withMessage("Question hash must be a valid 16-character hex string"),
  body("answerText")
    .notEmpty()
    .withMessage("Answer text is required")
    .isString()
    .withMessage("Answer text must be a string")
    .trim()
    .isLength({ min: 20 })
    .withMessage("Answer text must be at least 20 characters"),
  validationErrorHandler,
];
