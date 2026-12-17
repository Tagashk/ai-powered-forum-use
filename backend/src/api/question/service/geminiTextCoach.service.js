import { GoogleGenAI } from "@google/genai";

// Gemini configuration
const API_KEY = process.env.GEMINI_API_KEY;

const MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

const DEFAULT_TEXT_MODEL = "gemini-3.5-flash-lite";

const normalizeTextModel = (modelName) => {
  const normalized = String(modelName || "").trim();

  if (!normalized) {
    return DEFAULT_TEXT_MODEL;
  }

  return normalized;
};

const TEXT_MODEL = normalizeTextModel(process.env.GEMINI_TEXT_MODEL);

const DIMENSIONS = Number(process.env.GEMINI_EMBEDDING_DIMENSIONS || 768);

// Initialize Gemini.
const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

const callTextModel = async (contents, preferredModel = TEXT_MODEL) => {
  const normalizedModel = normalizeTextModel(preferredModel);
  const fallbackModels = [
    normalizedModel,
    "gemini-2.5-flash",
    "gemini-3.8-flash",
    DEFAULT_TEXT_MODEL,
  ].filter((model, index, all) => model && all.indexOf(model) === index);

  let lastError;

  for (const model of fallbackModels) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        return await ai.models.generateContent({ model, contents });
      } catch (error) {
        lastError = error;
        const message = String(error?.message || "").toLowerCase();
        const isTransient =
          message.includes("503") ||
          message.includes("unavailable") ||
          message.includes("high demand") ||
          message.includes("429") ||
          message.includes("resource exhausted") ||
          message.includes("temporarily");

        if (!isTransient && !message.includes("no longer available")) {
          throw error;
        }

        if (attempt === 1) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
    }
  }

  throw lastError;
};

// Normalize the vector so its magnitude is 1.
const normalizeEmbedding = (values) => {
  const magnitude = Math.sqrt(
    values.reduce((sum, value) => sum + value ** 2, 0),
  );

  if (!magnitude) {
    throw new Error("Gemini returned a zero-length embedding");
  }

  return values.map((value) => value / magnitude);
};

// Generate an embedding.
const createEmbedding = async (text, taskType) => {
  if (!ai) {
    throw new Error("GEMINI_API_KEY is missing from .env");
  }

  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Text is required to generate an embedding");
  }

  if (!Number.isInteger(DIMENSIONS) || DIMENSIONS <= 0) {
    throw new Error("Invalid embedding dimensions");
  }

  if (!String(API_KEY || "").trim()) {
    throw new Error(
      "GEMINI_API_KEY is missing. Set a valid Gemini API key in backend/.env.",
    );
  }

  let response;
  try {
    response = await ai.models.embedContent({
      model: MODEL,
      contents: text,
      config: {
        taskType,
        outputDimensionality: DIMENSIONS,
      },
    });
  } catch (error) {
    const status = error?.status || error?.code;
    if (status === 401 || status === "UNAUTHENTICATED") {
      throw new Error(
        "GEMINI_API_KEY was rejected by Gemini. Replace it with a valid API key in backend/.env.",
      );
    }
    throw error;
  }

  const values = response.embeddings?.[0]?.values;

  if (!Array.isArray(values) || values.length !== DIMENSIONS) {
    throw new Error("Gemini returned an invalid embedding");
  }

  return normalizeEmbedding(values);
};

const buildLocalDraftFeedback = ({ title, content }) => {
  const titleLength = title?.trim()?.length || 0;
  const contentLength = content?.trim()?.length || 0;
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
      "Your draft is a good start. Add precise context so others can reproduce and answer faster.",
    tips,
  };
};

const parseCoachResponse = (rawText, fallback) => {
  if (!rawText || typeof rawText !== "string") {
    return fallback;
  }

  const normalized = rawText.trim();

  const jsonCandidate = normalized
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    const parsed = JSON.parse(jsonCandidate);
    const summary =
      (parsed?.summary || parsed?.feedback || "").toString().trim() ||
      fallback.summary;

    const tips = Array.isArray(parsed?.tips)
      ? parsed.tips
          .map((tip) => String(tip).trim())
          .filter(Boolean)
          .slice(0, 6)
      : fallback.tips;

    return {
      summary,
      tips,
    };
  } catch {
    const lines = normalized
      .split("\n")
      .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
      .filter(Boolean);

    const summary = lines[0] || fallback.summary;
    const tips = lines.slice(1, 7);

    return {
      summary,
      tips: tips.length > 0 ? tips : fallback.tips,
    };
  }
};

export const generateDraftCoachFeedback = async ({ title, content }) => {
  if (!ai) {
    throw new Error("GEMINI_API_KEY is missing from .env");
  }

  const fallback = buildLocalDraftFeedback({ title, content });

  const prompt = `You are a senior programming forum coach. Review this question draft and improve clarity.

Return valid JSON only in this exact shape:
{
  "summary": "One concise paragraph",
  "tips": ["tip 1", "tip 2", "tip 3"]
}

Rules:
- Keep tips concrete and actionable.
- Focus on clarity, reproducibility, and technical context.
- 3 to 6 tips.
- No markdown.

Question Title:
${title}

Question Details:
${content}`;

  const response = await callTextModel(prompt);

  const parsed = parseCoachResponse(response?.text, fallback);

  return {
    feedback: parsed.summary,
    summary: parsed.summary,
    tips: parsed.tips,
    model: TEXT_MODEL,
  };
};

export const generateForumAssistantReply = async ({
  message,
  history = [],
  userName,
}) => {
  if (!ai) {
    throw new Error("GEMINI_API_KEY is missing from .env");
  }

  const historyBlock = history
    .map((item) => {
      const role = item?.role === "assistant" ? "Assistant" : "User";
      return `${role}: ${item?.content}`;
    })
    .join("\n")
    .trim();

  const prompt = `You are a programming-only assistant inside a programming forum app.

Scope rules:
- Answer only programming languages, software engineering, debugging, databases, APIs, frameworks, tools, DevOps, algorithms, and computer science questions.
- Do not answer medical, legal, political, entertainment, personal, general trivia, or unrelated lifestyle questions.
- If the latest request is outside scope, politely say: "I can only assist with programming-related issues."
- Stay concise and practical.
- Prefer actionable debugging steps and code examples.
- If uncertain, state assumptions.
- Use plain text and avoid markdown tables.

User name: ${userName || "Forum user"}

Conversation so far:
${historyBlock || "(no prior context)"}

Latest user message:
${message}`;

  const response = await callTextModel(prompt);
  const reply = String(response?.text || "").trim();

  if (!reply) {
    throw new Error("The AI service returned an empty response");
  }

  return {
    reply,
    model: TEXT_MODEL,
  };
};

// Generate an embedding for a question saved in MySQL.
export const generateQuestionEmbedding = async (title, content) => {
  const documentText = `
    title: ${title || "none"}
    text: ${content}
  `.trim();

  return createEmbedding(documentText, "RETRIEVAL_DOCUMENT");
};

// Generate an embedding for a user's search query.
export const generateQuestionQueryEmbedding = async (text) => {
  return createEmbedding(text, "RETRIEVAL_QUERY");
};

// Export model settings for vector.service.js.
export const embeddingSettings = {
  model: MODEL,
  dimensions: DIMENSIONS,
};
