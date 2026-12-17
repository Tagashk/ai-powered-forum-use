import { apiClient } from "../core/api.client.js";

function handleAnswerError(error) {
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return new Error("The request timed out. Please try again.");
    }
    return new Error(
      "Unable to connect to the server. Please check your connection.",
    );
  }

  const message = error.response.data?.msg || error.response.data?.message;
  return new Error(message || "Unable to process your answer.");
}

function normalizeAnswer(row = {}) {
  const firstName = row.firstName ?? row.first_name ?? "";
  const lastName = row.lastName ?? row.last_name ?? "";

  return {
    ...row,
    answerId: row.answerId ?? row.answer_id,
    questionId: row.questionId ?? row.question_id,
    userId: row.userId ?? row.user_id,
    createdAt: row.createdAt ?? row.created_at,
    updatedAt: row.updatedAt ?? row.updated_at,
    authorName:
      row.authorName ||
      [firstName, lastName].filter(Boolean).join(" ") ||
      "Community member",
  };
}

function buildLocalFitFeedback(answerText = "", questionText = "") {
  const text = String(answerText).trim();
  const stopWords = new Set([
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "for",
    "from",
    "how",
    "i",
    "in",
    "is",
    "it",
    "of",
    "on",
    "or",
    "that",
    "the",
    "this",
    "to",
    "was",
    "what",
    "when",
    "where",
    "why",
    "with",
  ]);

  const tokenize = (value) =>
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((token) => token.length >= 3 && !stopWords.has(token));

  const questionTokens = [...new Set(tokenize(questionText))];
  const answerTokens = new Set(tokenize(text));
  const overlapRatio = questionTokens.length
    ? questionTokens.filter((token) => answerTokens.has(token)).length /
      questionTokens.length
    : 0;

  if (overlapRatio < 0.15 || text.length < 60) {
    return {
      level: "Weak",
      note: "This answer is weak and does not clearly address the question. Reference the question details and add practical steps.",
    };
  }

  if (overlapRatio < 0.35 || text.length < 150) {
    return {
      level: "Partially Good",
      note: "This answer is partially good. It addresses part of the question, but it needs more detail tied to the exact problem and expected result.",
    };
  }

  return {
    level: "Good",
    note: "Your answer is relevant and reasonably detailed. Add a short code example or practical steps for extra clarity.",
  };
}

async function postAnswer(questionId, content) {
  try {
    const response = await apiClient.post("/api/answers", {
      questionId,
      content,
    });

    const payload = response.data?.data ?? response.data;
    return normalizeAnswer(payload?.answer ?? payload);
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function getAnswers(questionId, sortBy = "newest") {
  try {
    const response = await apiClient.get("/api/answers", {
      params: { questionId, sortBy },
    });

    const rows = response.data?.data ?? response.data ?? [];
    return Array.isArray(rows) ? rows.map(normalizeAnswer) : [];
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function getAnswersPage(
  questionId,
  { sortBy = "newest", page = 1, limit = 20 } = {},
) {
  try {
    const response = await apiClient.get("/api/answers", {
      params: { questionId, sortBy, page, limit },
    });

    const rows = response.data?.data ?? [];
    return {
      answers: Array.isArray(rows) ? rows.map(normalizeAnswer) : [],
      meta: response.data?.meta ?? {
        page,
        limit,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    };
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function getSingleAnswer(answerId) {
  try {
    const response = await apiClient.get(`/api/answers/${answerId}`);
    const payload = response.data?.data ?? response.data;
    return normalizeAnswer(payload);
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function updateAnswer(answerId, content) {
  try {
    const response = await apiClient.patch(`/api/answers/${answerId}`, {
      content,
    });

    const payload = response.data?.data ?? response.data;
    return normalizeAnswer(payload);
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function deleteAnswer(answerId) {
  try {
    const response = await apiClient.delete(`/api/answers/${answerId}`);
    return response.data;
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function voteAnswer(answerId, vote, reaction = null) {
  try {
    const response = await apiClient.post(`/api/answers/${answerId}/vote`, {
      vote,
      reaction,
    });
    return response.data?.data ?? response.data;
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function acceptAnswer(answerId, questionId) {
  try {
    const response = await apiClient.post(`/api/answers/${answerId}/accept`, {
      questionId,
    });
    return response.data?.data ?? response.data;
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function unacceptAnswer(answerId, questionId) {
  try {
    const response = await apiClient.delete(`/api/answers/${answerId}/accept`, {
      data: { questionId },
    });
    return response.data?.data ?? response.data;
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function assessAnswerFit(questionHash, answerText, questionText = "") {
  try {
    const response = await apiClient.post("/api/answers/assess-fit", {
      questionHash,
      answerText,
    });

    return response.data?.data ?? response.data;
  } catch (error) {
    // Keep the UI useful if backend fit endpoint is unavailable.
    if (
      !error.response ||
      error.response.status === 404 ||
      error.response.status === 501
    ) {
      return buildLocalFitFeedback(answerText, questionText);
    }

    throw handleAnswerError(error);
  }
}

async function listAnswerComments(answerId) {
  try {
    const response = await apiClient.get(`/api/answers/${answerId}/comments`);
    return response.data?.data ?? [];
  } catch (error) {
    throw handleAnswerError(error);
  }
}

async function createAnswerComment(answerId, content) {
  try {
    const response = await apiClient.post(`/api/answers/${answerId}/comments`, {
      content,
    });
    return response.data?.data ?? null;
  } catch (error) {
    throw handleAnswerError(error);
  }
}

export const answerService = {
  postAnswer,
  getAnswers,
  getAnswersPage,
  getSingleAnswer,
  updateAnswer,
  deleteAnswer,
  voteAnswer,
  acceptAnswer,
  unacceptAnswer,
  assessAnswerFit,
  listAnswerComments,
  createAnswerComment,
};
