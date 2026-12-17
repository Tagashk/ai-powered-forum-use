import { body, param, query } from "express-validator";

// export const RECOMMEND_THRESHOLD = 0.75;

// GET /api/questions
export const getQuestionsValidation = [
  query("search")
    .optional()
    .isString()
    .withMessage("Search must be a string")
    .trim(),

  query("tag")
    .optional({ checkFalsy: true })
    .isString()
    .withMessage("Tag must be a string")
    .trim()
    .isLength({ min: 1, max: 32 })
    .matches(/^[a-zA-Z0-9][a-zA-Z0-9.+#-]*$/)
    .withMessage("Tag contains invalid characters"),

  query("mine")
    .optional()
    .custom((value) => {
      const normalized = String(value).toLowerCase();
      return ["true", "false", "1", "0"].includes(normalized);
    })
    .withMessage("Mine must be true, false, 1, or 0")
    .customSanitizer((value) => {
      const normalized = String(value).toLowerCase();
      return normalized === "true" || normalized === "1";
    }),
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
];

// GET /api/questions/:questionHash
export const getSingleQuestionValidation = [
  param("questionHash")
    .trim()
    .matches(/^[a-f0-9]{16}$/i)
    .withMessage("Question hash must be a valid 16-character hex string"),
];

// GET /api/questions/search
export const searchQuestionsSemanticValidation = [
  query("query")
    .isString()
    .withMessage("Query must be a string")
    .bail()
    .trim()
    .isLength({ min: 5 })
    .withMessage("Query must contain at least 5 characters"),

  query("k")
    .optional()
    .isInt({ min: 1, max: 20 })
    .withMessage("k must be between 1 and 20")
    .toInt(),

  query("threshold")
    .optional()
    .isFloat({ min: 0, max: 1 })
    .withMessage("Threshold must be between 0 and 1")
    .toFloat(),
  query("tag")
    .optional({ checkFalsy: true })
    .isString()
    .withMessage("Tag must be a string")
    .trim()
    .isLength({ min: 1, max: 32 })
    .matches(/^[a-zA-Z0-9][a-zA-Z0-9.+#-]*$/)
    .withMessage("Tag contains invalid characters"),
];

// GET /api/questions/:questionHash/similar
export const getSimilarQuestionsValidation = [
  param("questionHash")
    .trim()
    .matches(/^[a-f0-9]{16}$/i)
    .withMessage("Invalid question hash"),

  query("k")
    .optional()
    .isInt({ min: 1, max: 20 })
    .withMessage("k must be between 1 and 20")
    .toInt(),

  query("threshold")
    .optional()
    .isFloat({ min: 0, max: 1 })
    .withMessage("Threshold must be between 0 and 1")
    .toFloat(),
];

export const createQuestionValidation = [
  body("title")
    .notEmpty()
    .withMessage("Question title is required")
    .isString()
    .withMessage("Question title must be string")
    .trim()
    .isLength({ min: 5, max: 255 })
    .withMessage("Question must be between 5 and 255 characters"),

  body("content")
    .notEmpty()
    .withMessage("Question contente is required")
    .isString()
    .withMessage("Question content must be string")
    .trim()
    .isLength({ min: 10 })
    .withMessage("Question must contain at least 5 characters"),
  body("tags")
    .optional()
    .isArray({ max: 5 })
    .withMessage("A question can have at most 5 tags"),
  body("tags.*")
    .optional()
    .isString()
    .bail()
    .trim()
    .isLength({ min: 1, max: 32 })
    .matches(/^[a-zA-Z0-9][a-zA-Z0-9.+#-]*$/)
    .withMessage("Tags must be 1–32 characters and contain valid characters"),
];

export const updateQuestionValidation = [
  param("questionHash")
    .trim()
    .matches(/^[a-f0-9]{16}$/i)
    .withMessage("Question hash must be a valid 16-character hex string"),
  body("title")
    .optional()
    .isString()
    .bail()
    .trim()
    .isLength({ min: 5, max: 255 })
    .withMessage("Question title must be between 5 and 255 characters"),
  body("content")
    .optional()
    .isString()
    .bail()
    .trim()
    .isLength({ min: 10 })
    .withMessage("Question content must contain at least 10 characters"),
  body("tags")
    .optional()
    .isArray({ max: 5 })
    .withMessage("A question can have at most 5 tags"),
  body("tags.*")
    .optional()
    .isString()
    .bail()
    .trim()
    .isLength({ min: 1, max: 32 })
    .matches(/^[a-zA-Z0-9][a-zA-Z0-9.+#-]*$/)
    .withMessage("Tags must be 1–32 characters and contain valid characters"),
  body("isClosed")
    .optional()
    .isBoolean()
    .withMessage("isClosed must be a boolean")
    .toBoolean(),
];

export const questionHashValidation = [
  param("questionHash")
    .trim()
    .matches(/^[a-f0-9]{16}$/i)
    .withMessage("Question hash must be a valid 16-character hex string"),
];

// POST /api/questions/draft-coach
export const generateQuestionDraftCoachValidation = [
  body("title")
    .isString()
    .withMessage("Question title must be a string")
    .bail()
    .trim()
    .isLength({ min: 5, max: 255 })
    .withMessage("Question title must be between 5 and 255 characters"),

  body("content")
    .isString()
    .withMessage("Question content must be a string")
    .bail()
    .trim()
    .isLength({ min: 10 })
    .withMessage("Question content must contain at least 10 characters"),
];
