import { body, param, query } from "express-validator";

export const generateChatReplyValidation = [
  body("sessionId")
    .optional({ nullable: true })
    .isInt({ min: 1 })
    .withMessage("sessionId must be a positive integer")
    .toInt(),

  body("message")
    .isString()
    .withMessage("Message must be a string")
    .bail()
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage("Message must be between 1 and 2000 characters"),

  body("history")
    .optional()
    .isArray({ max: 20 })
    .withMessage("History must be an array with up to 20 messages"),

  body("history.*.role")
    .optional()
    .isIn(["user", "assistant"])
    .withMessage("History role must be user or assistant"),

  body("history.*.content")
    .optional()
    .isString()
    .withMessage("History content must be a string")
    .bail()
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage("History content must be between 1 and 2000 characters"),

  body("documentId")
    .optional({ nullable: true })
    .isInt({ min: 1 })
    .withMessage("documentId must be a positive integer")
    .toInt(),
];

export const listChatSessionsValidation = [
  query("includeArchived")
    .optional()
    .isBoolean()
    .withMessage("includeArchived must be a boolean")
    .toBoolean(),
];

export const chatSessionIdValidation = [
  param("sessionId")
    .isInt({ min: 1 })
    .withMessage("sessionId must be a positive integer")
    .toInt(),
];

export const updateChatSessionValidation = [
  ...chatSessionIdValidation,
  body("title")
    .optional()
    .isString()
    .withMessage("title must be a string")
    .bail()
    .trim()
    .isLength({ min: 1, max: 255 })
    .withMessage("title must be between 1 and 255 characters"),
  body("isArchived")
    .optional()
    .isBoolean()
    .withMessage("isArchived must be a boolean")
    .toBoolean(),
];
