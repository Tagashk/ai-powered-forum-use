import { StatusCodes } from "http-status-codes";

import {
  createQuestionService,
  generateQuestionDraftCoachService,
  getQuestionsService,
  getSingleQuestionService,
  updateQuestionService,
  deleteQuestionService,
  getQuestionTagsService,
  searchQuestionsSemanticService,
  getSimilarQuestionsService,
  voteQuestionService,
} from "../service/question.service.js";
import {
  DEFAULT_RECOMMEND_K,
  DEFAULT_RECOMMEND_THRESHOLD,
} from "../../../config/recommend.config.js";

// POST /api/questions
export const createQuestionController = async (req, res, next) => {
  try {
    const { title, content, tags } = req.body;

    const result = await createQuestionService({
      userId: req.user.id,
      title,
      content,
      tags,
    });

    return res.status(StatusCodes.CREATED).json({
      success: true,
      message:
        result.embeddingStatus === "ready"
          ? "Question created successfully"
          : "Question created, but embedding generation failed",
      data: result.question,
      meta: {
        embeddingStatus: result.embeddingStatus,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateQuestionController = async (req, res, next) => {
  try {
    const result = await updateQuestionService(
      req.params.questionHash,
      req.user.id,
      req.body,
    );
    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Question updated successfully",
      data: result.question,
      meta: { embeddingStatus: result.embeddingStatus },
    });
  } catch (error) {
    next(error);
  }
};

export const deleteQuestionController = async (req, res, next) => {
  try {
    await deleteQuestionService(req.params.questionHash, req.user.id);
    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Question deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const getQuestionTagsController = async (req, res, next) => {
  try {
    const tags = await getQuestionTagsService();
    return res.status(StatusCodes.OK).json({
      success: true,
      data: tags,
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/questions/draft-coach
export const generateQuestionDraftCoachController = async (req, res, next) => {
  try {
    const { title, content } = req.body;

    const result = await generateQuestionDraftCoachService({
      title,
      content,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Draft feedback generated successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/questions
export const getQuestionsController = async (req, res, next) => {
  try {
    const { search, mine, tag, page, limit } = req.query;

    const result = await getQuestionsService({
      search,
      mine,
      tag,
      page,
      limit,
      userId: req.user.id,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Questions fetched successfully",
      data: result.data,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/questions/:questionHash
export const getSingleQuestionController = async (req, res, next) => {
  try {
    const { questionHash } = req.params;

    const result = await getSingleQuestionService(questionHash, req.user?.id);

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Question fetched successfully",
      question: result.question,
      answers: result.answers,
      answersMeta: result.answersMeta,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/questions/public/:questionHash
export const getPublicSingleQuestionController = async (req, res, next) => {
  try {
    const result = await getSingleQuestionService(req.params.questionHash);

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Question fetched successfully",
      question: result.question,
      answers: result.answers,
      answersMeta: result.answersMeta,
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/questions/search
export const searchQuestionsSemanticController = async (req, res, next) => {
  try {
    const { query, tag } = req.query;

    const k = Number(req.query.k || DEFAULT_RECOMMEND_K);

    const threshold = Number(
      req.query.threshold ?? DEFAULT_RECOMMEND_THRESHOLD,
    );

    const result = await searchQuestionsSemanticService(query, {
      k,
      threshold,
      tag,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Semantic search completed successfully",
      data: result.results,
      meta: {
        total: result.total,
        k,
        threshold,
        query,
      },
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/questions/:questionHash/similar
export const getSimilarQuestionsController = async (req, res, next) => {
  try {
    const { questionHash } = req.params;

    const k = Number(req.query.k || DEFAULT_RECOMMEND_K);

    const threshold = Number(
      req.query.threshold ?? DEFAULT_RECOMMEND_THRESHOLD,
    );

    const result = await getSimilarQuestionsService(questionHash, {
      k,
      threshold,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Similar questions fetched successfully",
      data: result.recommendations,
      meta: {
        total: result.total,
        k,
        threshold,
        questionHash,
      },
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/questions/public (public landing-page preview)
export const getPublicQuestionsController = async (req, res, next) => {
  try {
    const result = await getQuestionsService({
      search: null,
      mine: false,
      userId: null,
    });

    return res.status(StatusCodes.OK).json({
      success: true,
      message: "Public questions fetched successfully",
      data: result.data.slice(0, 3),
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/questions/:questionId/vote
export const voteQuestionController = async (req, res, next) => {
  try {
    const result = await voteQuestionService({
      questionId: req.params.questionId,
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
