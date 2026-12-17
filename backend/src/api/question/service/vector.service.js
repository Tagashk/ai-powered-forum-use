import { safeExecute } from "../../../../db/config.js";

import {
  generateQuestionEmbedding,
  generateQuestionQueryEmbedding,
  embeddingSettings,
} from "./geminiTextCoach.service.js";
import {
  DEFAULT_RECOMMEND_K,
  DEFAULT_RECOMMEND_THRESHOLD,
} from "../../../config/recommend.config.js";

const isUnknownColumnError = (error) =>
  error?.code === "ER_BAD_FIELD_ERROR" ||
  /Unknown column/i.test(error?.message || "");

// -----------------------------------------
// 1. COSINE SIMILARITY
// -----------------------------------------

// Compare two vectors and calculate how similar they are.
export const cosineSimilarity = (vectorA, vectorB) => {
  if (
    !Array.isArray(vectorA) ||
    !Array.isArray(vectorB) ||
    vectorA.length !== vectorB.length ||
    vectorA.length === 0
  ) {
    throw new Error("Invalid vectors for similarity comparison");
  }

  let dotProduct = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let i = 0; i < vectorA.length; i++) {
    dotProduct += vectorA[i] * vectorB[i];

    magnitudeA += vectorA[i] ** 2;
    magnitudeB += vectorB[i] ** 2;
  }

  const denominator = Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB);

  if (denominator === 0) {
    return 0;
  }

  return dotProduct / denominator;
};

// -----------------------------------------
// 2. SAVE OR UPDATE A QUESTION VECTOR
// -----------------------------------------

export const createQuestionVectorService = async (
  questionId,
  title,
  content,
) => {
  if (!questionId || !title || !content) {
    throw new Error("Question ID, title, and content are required");
  }

  // Combine the title and content into the text
  // that Gemini will use to generate the vector.
  const sourceText = `title: ${title}\ntext: ${content}`;

  // First create a pending record.
  // JSON_ARRAY() temporarily stores an empty JSON array.
  try {
    await safeExecute(
      `INSERT INTO question_vectors
        (question_id, source_text, embedding, status, model_name, dimensions)
       VALUES (?, ?, JSON_ARRAY(), 'pending', ?, ?)
       ON DUPLICATE KEY UPDATE
         source_text = VALUES(source_text),
         embedding = JSON_ARRAY(),
         status = 'pending',
         model_name = VALUES(model_name),
         dimensions = VALUES(dimensions)`,
      [
        questionId,
        sourceText,
        embeddingSettings.model,
        embeddingSettings.dimensions,
      ],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    await safeExecute(
      `INSERT INTO question_vectors
        (question_id, source_text, embedding, status)
       VALUES (?, ?, JSON_ARRAY(), 'pending')
       ON DUPLICATE KEY UPDATE
         source_text = VALUES(source_text),
         embedding = JSON_ARRAY(),
         status = 'pending'`,
      [questionId, sourceText],
    );
  }

  try {
    // Ask Gemini to generate the vector.
    const embedding = await generateQuestionEmbedding(title, content);

    // Save the vector and mark it as ready.
    await safeExecute(
      `UPDATE question_vectors
       SET embedding = ?,
           status = 'ready'
       WHERE question_id = ?`,
      [JSON.stringify(embedding), questionId],
    );

    return {
      questionId,
      status: "ready",
      dimensions: embedding.length,
      model: embeddingSettings.model,
    };
  } catch (error) {
    // If Gemini fails, mark the record as failed.
    await safeExecute(
      `UPDATE question_vectors
       SET status = 'failed'
       WHERE question_id = ?`,
      [questionId],
    );

    throw error;
  }
};

// -----------------------------------------
// 3. RETRY A FAILED QUESTION VECTOR
// -----------------------------------------

export const retryQuestionVectorService = async (questionId) => {
  const rows = await safeExecute(
    `SELECT question_id, title, content
     FROM questions
     WHERE question_id = ?
     LIMIT 1`,
    [questionId],
  );

  if (rows.length === 0) {
    throw new Error("Question not found");
  }

  const question = rows[0];

  return createQuestionVectorService(
    question.question_id,
    question.title,
    question.content,
  );
};

// -----------------------------------------
// 4. READ A VECTOR FROM MYSQL
// -----------------------------------------

const parseEmbedding = (embedding) => {
  // Depending on the MySQL driver configuration,
  // JSON might already be an array or might be a string.
  const parsed =
    typeof embedding === "string" ? JSON.parse(embedding) : embedding;

  if (!Array.isArray(parsed)) {
    throw new Error("Stored question vector is invalid");
  }

  return parsed;
};

// -----------------------------------------
// 5. FIND SIMILAR QUESTIONS
// -----------------------------------------

export const getSimilarQuestionsService = async (
  questionHash,
  { k = DEFAULT_RECOMMEND_K, threshold = DEFAULT_RECOMMEND_THRESHOLD } = {},
) => {
  // Validate the recommendation settings.
  if (!Number.isInteger(k) || k < 1 || k > 20) {
    throw new Error("k must be an integer between 1 and 20");
  }

  if (typeof threshold !== "number" || threshold < 0 || threshold > 1) {
    throw new Error("Threshold must be between 0 and 1");
  }

  // Find the question for which recommendations are requested.
  const currentRows = await safeExecute(
    `SELECT question_id, question_hash, title, content
     FROM questions
     WHERE question_hash = ?
     LIMIT 1`,
    [questionHash],
  );

  if (currentRows.length === 0) {
    throw new Error("Question not found");
  }

  const currentQuestion = currentRows[0];

  // Generate a query vector for the current question.
  const queryText = `${currentQuestion.title}\n${currentQuestion.content}`;

  const queryEmbedding = await generateQuestionQueryEmbedding(queryText);

  // Fetch vectors generated by the same Gemini model
  // and with the same dimensions.
  let storedVectors;

  try {
    storedVectors = await safeExecute(
      `SELECT
         q.question_id,
         q.question_hash,
         q.title,
         q.content,
         q.created_at,
         q.user_id,
         u.first_name,
         u.last_name,
         v.embedding
       FROM question_vectors v
       INNER JOIN questions q
         ON q.question_id = v.question_id
       INNER JOIN users u
         ON u.user_id = q.user_id
       WHERE v.status = 'ready'
         AND v.model_name = ?
         AND v.dimensions = ?
         AND q.question_id != ?`,
      [
        embeddingSettings.model,
        embeddingSettings.dimensions,
        currentQuestion.question_id,
      ],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    storedVectors = await safeExecute(
      `SELECT
         q.question_id,
         q.question_hash,
         q.title,
         q.content,
         q.created_at,
         q.user_id,
         u.first_name,
         u.last_name,
         v.embedding
       FROM question_vectors v
       INNER JOIN questions q
         ON q.question_id = v.question_id
       INNER JOIN users u
         ON u.user_id = q.user_id
       WHERE v.status = 'ready'
         AND q.question_id != ?`,
      [currentQuestion.question_id],
    );
  }

  // Compare the current question against every stored vector.
  const recommendations = storedVectors
    .map((row) => {
      const storedEmbedding = parseEmbedding(row.embedding);

      const similarity = cosineSimilarity(queryEmbedding, storedEmbedding);

      return {
        question_id: row.question_id,
        question_hash: row.question_hash,
        title: row.title,
        content: row.content,
        user_id: row.user_id,
        first_name: row.first_name,
        last_name: row.last_name,
        created_at: row.created_at,
        similarity: Number(similarity.toFixed(4)),
      };
    })

    // Remove questions below the similarity threshold.
    .filter((question) => question.similarity >= threshold)

    // Highest similarity comes first.
    .sort((a, b) => b.similarity - a.similarity)

    // Return only the requested number of recommendations.
    .slice(0, k);

  return {
    sourceQuestion: {
      question_id: currentQuestion.question_id,
      question_hash: currentQuestion.question_hash,
      title: currentQuestion.title,
    },
    total: recommendations.length,
    recommendations,
  };
};
