import express from "express";

import { authenticateUser } from "../../../middleware/authentication.js";
import { validationErrorHandler } from "../../../middleware/validation-handler.js";
import { createRevisionRouter } from "../../revision/revision.routes.js";

import {
  createQuestionController,
  generateQuestionDraftCoachController,
  getQuestionsController,
  getPublicSingleQuestionController,
  updateQuestionController,
  deleteQuestionController,
  getQuestionTagsController,
  getSingleQuestionController,
  searchQuestionsSemanticController,
  getSimilarQuestionsController,
  getPublicQuestionsController,
  voteQuestionController,
} from "../controller/question.controller.js";

import {
  createQuestionValidation,
  generateQuestionDraftCoachValidation,
  getQuestionsValidation,
  getSingleQuestionValidation,
  searchQuestionsSemanticValidation,
  getSimilarQuestionsValidation,
  updateQuestionValidation,
  questionHashValidation,
} from "../validation/question.validation.js";

const router = express.Router();

// Public preview for the landing page. Keep this before auth middleware.
router.get("/public", getPublicQuestionsController);
router.get(
  "/public/:questionHash",
  getSingleQuestionValidation,
  validationErrorHandler,
  getPublicSingleQuestionController,
);

// All remaining question routes require authentication.
router.use(authenticateUser);
router.use("/:questionHash/revisions", createRevisionRouter("question"));

// POST /api/questions
router.post(
  "/",
  createQuestionValidation,
  validationErrorHandler,
  createQuestionController,
);

// POST /api/questions/draft-coach
router.post(
  "/draft-coach",
  generateQuestionDraftCoachValidation,
  validationErrorHandler,
  generateQuestionDraftCoachController,
);

// GET /api/questions/search
router.get(
  "/search",
  searchQuestionsSemanticValidation,
  validationErrorHandler,
  searchQuestionsSemanticController,
);

// GET /api/questions/:questionHash/similar
router.get(
  "/:questionHash/similar",
  getSimilarQuestionsValidation,
  validationErrorHandler,
  getSimilarQuestionsController,
);

router.get("/tags", getQuestionTagsController);

// GET /api/questions
router.get(
  "/",
  getQuestionsValidation,
  validationErrorHandler,
  getQuestionsController,
);

// GET /api/questions/:questionHash
router.get(
  "/:questionHash",
  getSingleQuestionValidation,
  validationErrorHandler,
  getSingleQuestionController,
);

router.patch(
  "/:questionHash",
  updateQuestionValidation,
  validationErrorHandler,
  updateQuestionController,
);

router.delete(
  "/:questionHash",
  questionHashValidation,
  validationErrorHandler,
  deleteQuestionController,
);

// POST /api/questions/:questionId/vote
router.post(
  "/:questionId/vote",
  (req, res, next) => {
    const vote = Number(req.body?.vote);
    if (![-1, 0, 1].includes(vote)) {
      return res.status(400).json({ msg: "Vote must be 1, -1, or 0" });
    }
    if (!Number.isInteger(Number(req.params.questionId))) {
      return res.status(400).json({ msg: "A valid question ID is required" });
    }
    next();
  },
  voteQuestionController,
);

export default router;
