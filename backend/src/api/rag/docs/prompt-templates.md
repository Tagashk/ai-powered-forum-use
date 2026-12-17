# Prompt Templates

This project stores prompt templates inline in backend service files.

## RAG Answer Prompt

Source: [backend/src/api/rag/service/rag.Gemini.service.js](backend/src/api/rag/service/rag.Gemini.service.js)

Builder function: `buildPrompt({ query, context, history })`

Purpose:

- Answer strictly from retrieved PDF context.
- Enforce grounded behavior (no invented facts).
- Require inline source citations like `[Source 1]`.

Core rule block in prompt:

- Use only provided sources.
- Do not use outside knowledge.
- If not answerable from sources, say so.
- Keep concise and practical.

## Draft Coach Prompt

Source: [backend/src/api/question/service/geminiTextCoach.service.js](backend/src/api/question/service/geminiTextCoach.service.js)

Function: `generateDraftCoachFeedback({ title, content })`

Purpose:

- Improve forum question quality before posting.
- Return strict JSON (`summary`, `tips`) for UI consumption.

Design characteristics:

- Asks for 3-6 actionable tips.
- Emphasizes clarity and reproducibility.
- Includes a parser with fallback when model output is not clean JSON.

## Forum Assistant Prompt

Source: [backend/src/api/question/service/geminiTextCoach.service.js](backend/src/api/question/service/geminiTextCoach.service.js)

Function: `generateForumAssistantReply({ message, history, userName })`

Purpose:

- Provide programming-only assistant responses inside the forum.
- Reject out-of-scope topics with a fixed boundary sentence.

Scope constraints in prompt:

- In-scope: programming, debugging, frameworks, APIs, DB, DevOps, CS.
- Out-of-scope: non-programming topics.
- Style: concise, practical, no markdown tables.

## Model and Fallback Strategy

Both RAG and question-assistant flows use fallback model attempts.

Observed pattern:

- Primary model from env variable.
- Retry/fallback to additional Gemini models when needed.
- Small delay between retries for transient failures.

## Recommendation

If prompts grow, move them into dedicated files (for example under this folder) and import them from service modules. This helps versioning and prompt review.
