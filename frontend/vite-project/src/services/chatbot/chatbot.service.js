import { apiClient } from "../core/api.client.js";

function handleChatError(error) {
  if (!error.response) {
    return new Error("Unable to reach the assistant right now.");
  }

  const message =
    error.response?.data?.msg ||
    error.response?.data?.message ||
    "Assistant request failed.";

  return new Error(message);
}

async function sendMessage({
  message,
  history = [],
  sessionId = null,
  documentId = null,
}) {
  try {
    const response = await apiClient.post("/api/chat", {
      sessionId,
      message,
      history,
      documentId,
    });

    const payload = response.data?.data ?? {};

    return {
      reply: payload.reply || "I could not generate a response.",
      model: payload.model,
      sessionId: payload.sessionId ?? sessionId ?? null,
      grounded: payload.grounded,
      sources: Array.isArray(payload.sources) ? payload.sources : [],
    };
  } catch (error) {
    throw handleChatError(error);
  }
}

async function getSessions({ includeArchived = false } = {}) {
  try {
    const response = await apiClient.get("/api/chat/sessions", {
      params: { includeArchived },
    });

    const rows = response.data?.data ?? [];
    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    throw handleChatError(error);
  }
}

async function getSessionMessages(sessionId) {
  try {
    const response = await apiClient.get(
      `/api/chat/sessions/${sessionId}/messages`,
    );
    const rows = response.data?.data ?? [];

    return Array.isArray(rows)
      ? rows.map((item) => ({
          role: item.role,
          content: item.content,
        }))
      : [];
  } catch (error) {
    throw handleChatError(error);
  }
}

async function updateSession(sessionId, payload) {
  try {
    const response = await apiClient.patch(
      `/api/chat/sessions/${sessionId}`,
      payload,
    );
    return response.data?.data ?? null;
  } catch (error) {
    throw handleChatError(error);
  }
}

async function deleteSession(sessionId) {
  try {
    const response = await apiClient.delete(`/api/chat/sessions/${sessionId}`);
    return response.data?.data ?? null;
  } catch (error) {
    throw handleChatError(error);
  }
}

export const chatbotService = {
  sendMessage,
  getSessions,
  getSessionMessages,
  updateSession,
  deleteSession,
};
