import { param, query, body } from "express-validator";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";

export const documentIdPramValidation = [
  param("documentId")
    .isInt({ min: 1 })
    .withMessage("Document ID must be a positive integer")
    .toInt(),
  validationErrorHandler,
];

export const searchInDocumentValidation = [
  ...documentIdPramValidation,
  query("query")
    .trim()
    .isString()
    .isLength({ min: 2, max: 1000 })
    .withMessage("Query must contain 2 to 1000 characters"),
  query("k")
    .optional()
    .isInt({ min: 1, max: 20 })
    .withMessage("k must be between 1 and 20")
    .toInt(),
  validationErrorHandler,
];

export const queryDocumentBodyValidation = [
  param("documentId")
    .isInt({ min: 1 })
    .withMessage("Document ID must be a positive integer")
    .toInt(),
  body("query")
    .trim()
    .isString()
    .isLength({ min: 2, max: 2000 })
    .withMessage("Query must contain 2 to 2000 characters"),
  body("history")
    .optional()
    .isArray({ max: 20 })
    .withMessage("History must contain at most 20 messages"),
  validationErrorHandler,
];
