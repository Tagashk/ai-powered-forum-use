import { apiClient } from "../core/api.client.js";

function getApiBaseUrl() {
  const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL;
  if (typeof configuredBaseUrl === "string" && configuredBaseUrl.trim()) {
    return configuredBaseUrl.trim().replace(/\/$/, "");
  }
  return "";
}

async function handleRagError(error) {
  if (!error.response)
    return new Error("Unable to reach the document service.");

  let responseData = error.response.data;

  if (typeof Blob !== "undefined" && responseData instanceof Blob) {
    try {
      const text = await responseData.text();
      responseData = text ? JSON.parse(text) : null;
    } catch {
      responseData = null;
    }
  }

  return new Error(
    responseData?.msg ||
      responseData?.message ||
      `Document request failed (${error.response.status}).`,
  );
}

export async function listRagDocuments() {
  try {
    const response = await apiClient.get("/api/rag/documents");
    return response.data?.data ?? [];
  } catch (error) {
    throw await handleRagError(error);
  }
}

export async function uploadRagDocument(file, onUploadProgress) {
  try {
    const form = new FormData();
    form.append("file", file);

    const response = await apiClient.post("/api/rag/documents", form, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress,
    });

    return response.data?.data ?? null;
  } catch (error) {
    throw await handleRagError(error);
  }
}

export async function getRagDocument(documentId) {
  try {
    const response = await apiClient.get(`/api/rag/documents/${documentId}`);
    return response.data?.data ?? null;
  } catch (error) {
    throw await handleRagError(error);
  }
}

export async function searchRagDocument(documentId, query, k = 5) {
  try {
    const response = await apiClient.get(
      `/api/rag/documents/${documentId}/search`,
      { params: { query, k } },
    );
    return response.data?.data ?? [];
  } catch (error) {
    throw await handleRagError(error);
  }
}

export async function queryRagDocument(documentId, query, history = []) {
  try {
    const response = await apiClient.post(
      `/api/rag/documents/${documentId}/query`,
      { query, history },
    );
    return response.data?.data ?? null;
  } catch (error) {
    throw await handleRagError(error);
  }
}

export async function queryRagDocumentStream(
  documentId,
  query,
  history = [],
  { onChunk } = {},
) {
  const token = localStorage.getItem("token");
  const response = await fetch(
    `${getApiBaseUrl()}/api/rag/documents/${documentId}/query/stream`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, history }),
    },
  );

  if (!response.ok) {
    let message = `Document request failed (${response.status}).`;
    try {
      const body = await response.json();
      message = body?.msg || body?.message || message;
    } catch {
      // ignore parse failure and use generic message
    }
    throw new Error(message);
  }

  if (!response.body) {
    throw new Error("Streaming is not supported in this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalData = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.trim()) continue;

      let payload;
      try {
        payload = JSON.parse(line);
      } catch {
        continue;
      }

      if (payload.type === "chunk" && payload.content) {
        if (onChunk) onChunk(String(payload.content));
      }

      if (payload.type === "error") {
        throw new Error(payload.message || "Streaming failed");
      }

      if (payload.type === "done") {
        finalData = payload.data;
      }
    }
  }

  return finalData;
}

export async function deleteRagDocument(documentId) {
  try {
    const response = await apiClient.delete(`/api/rag/documents/${documentId}`);
    return response.data?.data ?? null;
  } catch (error) {
    throw await handleRagError(error);
  }
}

export async function getRagDocumentFileBlob(documentId) {
  try {
    const response = await apiClient.get(
      `/api/rag/documents/${documentId}/file`,
      {
        responseType: "blob",
      },
    );

    if (!response.data || response.data.size === 0) {
      throw new Error("The PDF file is empty or unavailable.");
    }

    return response.data;
  } catch (error) {
    throw await handleRagError(error);
  }
}

export function getRagDocumentFileUrl(documentId) {
  const base = getApiBaseUrl();
  return `${base}/api/rag/documents/${documentId}/file`;
}
