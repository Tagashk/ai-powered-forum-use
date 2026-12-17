import { StatusCodes } from "http-status-codes";
import {
  assessAnswerFitService,
  createAnswerService,
  deleteAnswerService,
  getAnswersService,
  getSingleAnswerService,
  updateAnswerService,
  voteAnswerService,
  setAcceptedAnswerService,
  unsetAcceptedAnswerService,
  listAnswerCommentsService,
  createAnswerCommentService,
} from "../service/answer.service.js";

/**
 * Handles creating a new answer.
 *
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The Express next function.
 * @returns {Promise<void>}
 */
export const createAnswerController = async (req, res, next) => {
  try {
    const { questionId, content } = req.body;
    const answer = await createAnswerService({
      questionId,
      content,
      userId: req.user.id,
    });
    res.status(StatusCodes.CREATED).json({
      success: true,
      message: "Answer posted successfully.",
      data: answer,
    });
  } catch (error) {
    next(error);
  }
};

export const assessAnswerFitController = async (req, res, next) => {
  try {
    const { questionHash, answerText } = req.body;

    const result = await assessAnswerFitService({
      questionHash,
      answerText,
      userId: req.user.id ?? req.user.userId,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Answer fit assessed successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAnswer = async (req, res, next) => {
  try {
    // extract the answer ID
    const { id: answerId } = req.params;

    // get the user ID from the user object
    const userId = req.user.id ?? req.user.userId;

    // now call the delete function on service
    const result = await deleteAnswerService(answerId, userId);

    // now, lets send back a success response inside the try

    return res.status(StatusCodes.OK).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
};

export const getAnswersController = async (req, res, next) => {
  try {
    const { questionId, sortBy, page, limit } = req.query;

    const result = await getAnswersService(
      questionId,
      sortBy,
      page,
      limit,
      req.user?.id,
    );

    return res.status(StatusCodes.OK).json({
      success: true,
      count: result.data.length,
      data: result.data,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
};

export const getSingleAnswerController = async (req, res, next) => {
  try {
    // extracting the answer ID from the route parameters

    const { id: answerId } = req.params;

    // like above, we call the function from the service and returna  single answer

    const answer = await getSingleAnswerService(answerId);

    return res.status(StatusCodes.OK).json({
      success: true,
      data: answer,
    });
  } catch (error) {
    next(error);
  }
};

// wiring our updater function

export const updateAnswer = async (req, res, next) => {
  try {
    // 1. Extract the answer ID from route params
    const { id: answerId } = req.params;

    // 2. Extract the authenticated user's ID
    const userId = req.user.id ?? req.user.userId;

    // 3. Call the update service passing the body data
    const updatedAnswer = await updateAnswerService(answerId, userId, req.body);

    // 4. Return the success response
    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Answer updated successfully.",
      data: updatedAnswer,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAnswerController = async (req, res, next) => {
  try {
    const { answerId } = req.params;
    const userId = req.user.id ?? req.user.userId;
    const updatedAnswer = await updateAnswerService(answerId, userId, req.body);

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Answer updated successfully.",
      data: updatedAnswer,
    });
  } catch (error) {
    next(error);
  }
};

// Delete Answer Controller
export const deleteAnswerController = async (req, res, next) => {
  try {
    const { answerId } = req.params;
    const userId = req.user.id ?? req.user.userId;
    const result = await deleteAnswerService(answerId, userId);

    return res.status(StatusCodes.OK).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    next(error);
  }
};

// Vote Answer Controller
export const voteAnswerController = async (req, res, next) => {
  try {
    const result = await voteAnswerService({
      answerId: req.params.answerId,
      userId: req.user.id,
      vote: req.body.vote,
      reaction: req.body.reaction,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Vote recorded successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// Set Accepted Answer Controller
export const setAcceptedAnswerController = async (req, res, next) => {
  try {
    const result = await setAcceptedAnswerService({
      answerId: req.params.answerId,
      questionId: req.body.questionId,
      userId: req.user.id,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Answer accepted successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// Unset Accepted Answer Controller
export const unsetAcceptedAnswerController = async (req, res, next) => {
  try {
    const result = await unsetAcceptedAnswerService({
      answerId: req.params.answerId,
      questionId: req.body.questionId,
      userId: req.user.id,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Accepted answer removed successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// List Answer Comments Controller
export const listAnswerCommentsController = async (req, res, next) => {
  try {
    const data = await listAnswerCommentsService(req.params.answerId);
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// Create Answer Comment Controller
export const createAnswerCommentController = async (req, res, next) => {
  try {
    const data = await createAnswerCommentService({
      answerId: req.params.answerId,
      userId: req.user.id,
      content: req.body.content,
    });
    res.status(StatusCodes.CREATED).json({
      success: true,
      message: "Comment posted successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};
