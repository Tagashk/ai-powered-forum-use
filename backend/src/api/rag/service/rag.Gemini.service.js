import { GoogleGenAI } from "@google/genai";

const API_KEY = process.env.GEMINI_API_KEY;
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash-lite";
const ai = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

const buildPrompt = ({ query, context = [], history = [] }) => {
  const contextBlock = context
    .map((item, index) => `[Source ${index + 1}]\n${item.content}`)
    .join("\n\n");

  const historyBlock = history
    .slice(-8)
    .map(
      (item) =>
        `${item?.role === "assistant" ? "Assistant" : "User"}: ${item?.content || ""}`,
    )
    .join("\n")
    .trim();

  return `You are an assistant answering strictly from the uploaded PDF context below.

Rules:
- Use only the provided sources.
- Do not invent facts or refer to outside knowledge.
- If the sources do not answer the question, say that clearly.
- Cite supporting sources inline using [Source 1], [Source 2], etc.
- Keep the answer concise and practical.

Conversation:
${historyBlock || "(no prior context)"}

Question:
${query}

PDF context:
${contextBlock}`;
};

export const generateRagDocumentAnswer = async ({
  query,
  context = [],
  history = [],
}) => {
  if (!ai) throw new Error("GEMINI_API_KEY is missing from .env");

  if (!context.length) {
    return {
      answer: "I could not find relevant text in this PDF for that question.",
      model: TEXT_MODEL,
      grounded: false,
    };
  }

  const prompt = buildPrompt({ query, context, history });

  let response;
  let lastError;
  const models = [TEXT_MODEL, "gemini-2.5-flash", "gemini-3.8-flash"].filter(
    (model, index, all) => all.indexOf(model) === index,
  );

  for (const model of models) {
    try {
      response = await ai.models.generateContent({ model, contents: prompt });
      break;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }

  if (!response) throw lastError;

  const answer = String(response?.text || "").trim();
  if (!answer) throw new Error("The AI service returned an empty response");

  return { answer, model: TEXT_MODEL, grounded: true };
};

export const streamRagDocumentAnswer = async ({
  query,
  context = [],
  history = [],
  onToken,
}) => {
  if (!ai) throw new Error("GEMINI_API_KEY is missing from .env");

  if (!context.length) {
    const fallback =
      "I could not find relevant text in this PDF for that question.";
    if (onToken) onToken(fallback);
    return { answer: fallback, model: TEXT_MODEL, grounded: false };
  }

  const prompt = buildPrompt({ query, context, history });
  let answer = "";
  let streamError;
  const models = [TEXT_MODEL, "gemini-2.5-flash", "gemini-3.8-flash"].filter(
    (model, index, all) => all.indexOf(model) === index,
  );

  for (const model of models) {
    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents: prompt,
      });

      for await (const chunk of stream) {
        const token = String(chunk?.text || "");
        if (!token) continue;
        answer += token;
        if (onToken) onToken(token);
      }

      break;
    } catch (error) {
      streamError = error;
      answer = "";
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  }

  if (!answer) {
    if (streamError) {
      const fallback = await generateRagDocumentAnswer({
        query,
        context,
        history,
      });
      if (onToken) onToken(fallback.answer);
      return fallback;
    }
    throw new Error("The AI service returned an empty response");
  }

  return { answer: answer.trim(), model: TEXT_MODEL, grounded: true };
};
