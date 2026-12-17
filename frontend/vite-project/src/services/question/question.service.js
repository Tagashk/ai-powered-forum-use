import { apiClient } from "../core/api.client.js";

/**
 * Converts API errors into user-friendly messages.
 */
function handleQuestionError(error) {
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return new Error("The request timed out. Please try again.");
    }

    return new Error(
      "Unable to connect to the server. Please check your connection.",
    );
  }

  const { status, data } = error.response;
  const message = data?.msg || data?.message;

  switch (status) {
    case 400:
      return new Error(message || "Please check your question details.");

    case 401:
      return new Error("Your session has expired. Please log in again.");

    case 403:
      return new Error("You are not authorized to perform this action.");

    case 404:
      return new Error(message || "Question not found.");

    case 500:
      return new Error("Something went wrong on the server. Please try again.");

    case 503:
      return new Error("The AI service is temporarily unavailable.");

    default:
      return new Error(message || "An unexpected error occurred.");
  }
}

function normalizeAuthorFromRow(row = {}) {
  const firstName = row.firstName ?? row.first_name ?? "";
  const lastName = row.lastName ?? row.last_name ?? "";
  const fullName = [firstName, lastName].filter(Boolean).join(" ").trim();

  return {
    id: row.userId ?? row.user_id,
    firstName,
    lastName,
    fullName,
  };
}

function normalizeAnswer(row = {}) {
  const author = normalizeAuthorFromRow(row);

  return {
    ...row,
    answerId: row.answerId ?? row.answer_id,
    questionId: row.questionId ?? row.question_id,
    userId: row.userId ?? row.user_id,
    createdAt: row.createdAt ?? row.created_at,
    updatedAt: row.updatedAt ?? row.updated_at,
    author,
    authorName: (row.authorName ?? author.fullName) || "Community member",
  };
}

function normalizeQuestion(row = {}) {
  const author = normalizeAuthorFromRow(row);
  const rawTags = row.tags ?? row.tag_names ?? [];
  const tags = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === "string" && rawTags
      ? rawTags.split(",")
      : [];

  return {
    ...row,
    id: row.id ?? row.question_id,
    questionId: row.questionId ?? row.question_id,
    questionHash: row.questionHash ?? row.question_hash ?? row.hash,
    userId: row.userId ?? row.user_id,
    createdAt: row.createdAt ?? row.created_at,
    updatedAt: row.updatedAt ?? row.updated_at,
    answerCount: row.answerCount ?? row.answer_count ?? 0,
    isClosed: Boolean(Number(row.isClosed ?? row.is_closed ?? 0)),
    tags: tags.map((tag) => String(tag).trim()).filter(Boolean),
    voteScore: Number(row.voteScore ?? row.vote_score ?? 0),
    userVote: Number(row.userVote ?? row.user_vote ?? 0),
    userReaction: row.userReaction ?? row.user_reaction ?? null,
    loveCount: Number(row.loveCount ?? row.love_count ?? 0),
    likeCount: Number(row.likeCount ?? row.like_count ?? 0),
    dislikeCount: Number(row.dislikeCount ?? row.dislike_count ?? 0),
    author,
    authorName: (row.authorName ?? author.fullName) || "Community member",
  };
}

function omitEmptyQueryParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== "" && value != null),
  );
}

function buildLocalDraftFeedback(draft = {}) {
  const titleLength = draft?.title?.trim()?.length || 0;
  const contentLength = draft?.content?.trim()?.length || 0;
  const tips = [];

  if (titleLength < 12) {
    tips.push(
      "Make the title more specific by naming the exact error or behavior.",
    );
  }

  if (contentLength < 80) {
    tips.push(
      "Add more context: expected result, actual result, and steps you already tried.",
    );
  }

  tips.push(
    "Include relevant versions (framework, runtime, browser) when debugging.",
  );

  return {
    summary:
      "Draft coach endpoint is not configured yet, so this is a local quality check.",
    tips,
  };
}

/**
 * Gets all questions.
 * Supports search and filtering by authenticated user.
 */
async function getQuestions(params = {}) {
  try {
    const response = await apiClient.get("/api/questions", {
      params: omitEmptyQueryParams(params),
    });

    const rows = response.data?.data ?? response.data ?? [];
    return Array.isArray(rows) ? rows.map(normalizeQuestion) : [];
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Semantic search with graceful fallback to keyword search.
 */
async function searchQuestionsSemantic(query, { k, threshold, tag } = {}) {
  const normalizedQuery = query?.trim();

  try {
    const params = { query: normalizedQuery };
    if (k != null) params.k = k;
    if (threshold != null) params.threshold = threshold;
    if (tag) params.tag = tag;

    const response = await apiClient.get("/api/questions/search", { params });
    const rows = response.data?.data ?? [];
    const normalized = Array.isArray(rows) ? rows.map(normalizeQuestion) : [];

    if (normalized.length === 0 && normalizedQuery) {
      return getQuestions(
        omitEmptyQueryParams({ search: normalizedQuery, tag }),
      );
    }

    return normalized.slice(0, k ?? 3);
  } catch (error) {
    if (error.response?.status === 503 && normalizedQuery) {
      return getQuestions(
        omitEmptyQueryParams({ search: normalizedQuery, tag }),
      );
    }

    throw handleQuestionError(error);
  }
}

/**
 * Gets one question and its answers.
 */
async function getSingleQuestion(questionHash) {
  try {
    const response = await apiClient.get(`/api/questions/${questionHash}`);

    const payload = response.data ?? {};
    const question = normalizeQuestion(
      payload.question ?? payload.data ?? payload,
    );
    const answerRows = payload.answers ?? payload.data?.answers ?? [];

    return {
      ...payload,
      question,
      answers: Array.isArray(answerRows) ? answerRows.map(normalizeAnswer) : [],
      answersMeta: payload.answersMeta ?? {
        total: Array.isArray(answerRows) ? answerRows.length : 0,
      },
    };
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/** Gets a visible question and its answers without requiring authentication. */
async function getPublicSingleQuestion(questionHash) {
  try {
    const response = await apiClient.get(
      `/api/questions/public/${questionHash}`,
    );

    const payload = response.data ?? {};
    const question = normalizeQuestion(payload.question ?? payload);
    const answerRows = payload.answers ?? [];

    return {
      ...payload,
      question,
      answers: Array.isArray(answerRows) ? answerRows.map(normalizeAnswer) : [],
      answersMeta: payload.answersMeta ?? {
        total: Array.isArray(answerRows) ? answerRows.length : 0,
      },
    };
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Gets AI feedback for a question draft.
 */
async function generateQuestionDraftCoach(draft) {
  try {
    const response = await apiClient.post("/api/questions/draft-coach", draft);

    return response.data?.data ?? response.data;
  } catch (error) {
    // Some deployments do not expose /draft-coach yet.
    if (error.response?.status === 404 || error.response?.status === 501) {
      return buildLocalDraftFeedback(draft);
    }

    throw handleQuestionError(error);
  }
}

/**
 * Creates and submits a question.
 */
async function createQuestion(question) {
  try {
    const response = await apiClient.post("/api/questions", question);

    const raw = response.data?.data ?? response.data?.question ?? response.data;
    return normalizeQuestion(raw);
  } catch (error) {
    throw handleQuestionError(error);
  }
}

async function updateQuestion(questionHash, changes) {
  try {
    const response = await apiClient.patch(
      `/api/questions/${questionHash}`,
      changes,
    );
    return {
      question: normalizeQuestion(response.data?.data ?? {}),
      embeddingStatus: response.data?.meta?.embeddingStatus ?? "unchanged",
    };
  } catch (error) {
    throw handleQuestionError(error);
  }
}

async function deleteQuestion(questionHash) {
  try {
    await apiClient.delete(`/api/questions/${questionHash}`);
  } catch (error) {
    throw handleQuestionError(error);
  }
}

async function getQuestionTags() {
  try {
    const response = await apiClient.get("/api/questions/tags");
    const tags = response.data?.data ?? [];
    return Array.isArray(tags) ? tags : [];
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Gets questions similar to the currently opened question.
 */
async function getSimilarQuestions(questionHash, { k = 5, threshold } = {}) {
  try {
    const params = { k };
    if (threshold != null) params.threshold = threshold;

    const response = await apiClient.get(
      `/api/questions/${questionHash}/similar`,
      { params },
    );

    const rows = response.data?.recommendations ?? response.data?.data ?? [];
    return Array.isArray(rows) ? rows.map(normalizeQuestion) : [];
  } catch (error) {
    if (error.response?.status === 404) return [];
    throw handleQuestionError(error);
  }
}

/**
 * Gets the public three-question landing preview.
 */
async function getPublicQuestions() {
  try {
    const response = await apiClient.get("/api/questions/public");
    const rows = response.data?.data ?? [];
    return Array.isArray(rows) ? rows.slice(0, 3).map(normalizeQuestion) : [];
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Gets all questions (paged).
 * Supports search and filtering by authenticated user.
 */
async function getQuestionsPage(params = {}) {
  try {
    const response = await apiClient.get("/api/questions", {
      params: omitEmptyQueryParams(params),
    });
    const rows = response.data?.data ?? [];
    return {
      questions: Array.isArray(rows) ? rows.map(normalizeQuestion) : [],
      meta: response.data?.meta ?? {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    };
  } catch (error) {
    throw handleQuestionError(error);
  }
}

async function getPersonalizedFeedPage(params = {}) {
  try {
    const response = await apiClient.get("/api/feed", { params });
    const rows = response.data?.data ?? [];
    return {
      questions: Array.isArray(rows) ? rows.map(normalizeQuestion) : [],
      meta: response.data?.meta ?? {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    };
  } catch (error) {
    throw handleQuestionError(error);
  }
}

/**
 * Votes a question up or down.
 */
async function voteQuestion(questionId, vote, reaction = null) {
  try {
    const response = await apiClient.post(`/api/questions/${questionId}/vote`, {
      vote,
      reaction,
    });
    return response.data?.data ?? null;
  } catch (error) {
    throw handleQuestionError(error);
  }
}

export const questionService = {
  getQuestions,
  getPublicQuestions,
  getQuestionsPage,
  getPersonalizedFeedPage,
  searchQuestionsSemantic,
  getSingleQuestion,
  getPublicSingleQuestion,
  generateQuestionDraftCoach,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  getQuestionTags,
  voteQuestion,
  getSimilarQuestions,
};

export {
  getQuestions,
  getPublicQuestions,
  searchQuestionsSemantic,
  getSingleQuestion,
  getPublicSingleQuestion,
  generateQuestionDraftCoach,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  getQuestionTags,
  voteQuestion,
  getSimilarQuestions,
  getQuestionsPage,
  getPersonalizedFeedPage,
};
