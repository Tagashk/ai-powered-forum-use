import express from "express";
import {
  assessAnswerFitController,
  createAnswerController,
  deleteAnswerController,
  getAnswersController,
  getSingleAnswerController,
  updateAnswerController,
  voteAnswerController,
  setAcceptedAnswerController,
  unsetAcceptedAnswerController,
  listAnswerCommentsController,
  createAnswerCommentController,
} from "../controller/answer.controller.js";
import {
  assessAnswerFitValidation,
  answerIdValidation,
  createAnswerValidation,
  getAnswersValidation,
  updateAnswerValidation,
  voteAnswerValidation,
  acceptedAnswerValidation,
} from "../validations/answer.validation.js";
import { authenticateUser } from "../../../middleware/authentication.js";
import { createRevisionRouter } from "../../revision/revision.routes.js";

const router = express.Router();
router.use(
  "/:answerId/revisions",
  authenticateUser,
  createRevisionRouter("answer"),
);

/**
 * @route POST /api/answers
 * @desc Post a new answer
 * @access Protected
 */
router.post(
  "/",
  authenticateUser,
  createAnswerValidation,
  createAnswerController,
);

router.post(
  "/assess-fit",
  authenticateUser,
  assessAnswerFitValidation,
  assessAnswerFitController,
);

/**
 * @route GET /api/answers
 * @desc Get answers for a question with pagination
 * @access Public
 */
router.get(
  "/",
  (req, res, next) =>
    req.headers.authorization ? authenticateUser(req, res, next) : next(),
  getAnswersValidation,
  getAnswersController,
);

/**
 * @route GET /api/answers/:answerId
 * @desc get one answer
 * @access Public
 */

router.get("/:answerId", answerIdValidation, getSingleAnswerController);

/**
 * @route PATCH /api/answers/:answerId
 * @desc update one answer
 * @access Protected
 */

router.patch(
  "/:answerId",
  authenticateUser,
  updateAnswerValidation,
  updateAnswerController,
);

router.post(
  "/:answerId/vote",
  authenticateUser,
  voteAnswerValidation,
  voteAnswerController,
);

router.post(
  "/:answerId/accept",
  authenticateUser,
  acceptedAnswerValidation,
  setAcceptedAnswerController,
);

router.delete(
  "/:answerId/accept",
  authenticateUser,
  acceptedAnswerValidation,
  unsetAcceptedAnswerController,
);

router.delete(
  "/:answerId",
  authenticateUser,
  answerIdValidation,
  deleteAnswerController,
);

// Comment routes
router.get(
  "/:answerId/comments",
  answerIdValidation,
  listAnswerCommentsController,
);
router.post(
  "/:answerId/comments",
  authenticateUser,
  answerIdValidation,
  createAnswerCommentController,
);

export default router;
