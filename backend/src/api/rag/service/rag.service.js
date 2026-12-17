import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { safeExecute } from "../../../../db/config.js";
import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../../utils/errors/index.js";
import {
  generateQuestionQueryEmbedding,
  generateQuestionEmbedding,
} from "../../question/service/geminiTextCoach.service.js";
import { cosineSimilarity } from "../../question/service/vector.service.js";
import {
  generateRagDocumentAnswer,
  streamRagDocumentAnswer,
} from "./rag.Gemini.service.js";
import { uploadRoot } from "../rag.uplode.config.js";

const DEFAULT_K = Number(process.env.RAG_SEARCH_K || 10);
const DEFAULT_THRESHOLD = Number(process.env.RAG_SEARCH_THRESHOLD || 0.45);

const positiveInt = (value, fallback) => {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

const CHUNK_CHARS = positiveInt(process.env.RAG_CHUNK_CHARS, 1400);
// Overlap applies when one paragraph is longer than a chunk and must be cut.
const CHUNK_OVERLAP = Math.min(
  Math.max(0, Math.floor(Number(process.env.RAG_CHUNK_OVERLAP) || 0)),
  Math.floor(CHUNK_CHARS / 2),
);
const MAX_CHUNKS_PER_DOC = positiveInt(process.env.RAG_MAX_CHUNKS_PER_DOC, 500);
const MAX_PDFS_PER_USER = positiveInt(process.env.RAG_MAX_PDFS_PER_USER, 20);
const MIN_TEXT_CHARS = positiveInt(process.env.RAG_MIN_TEXT_CHARS, 50);

const parseStoredEmbedding = (value) => {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(parsed))
    throw new Error("Invalid stored document embedding");
  return parsed;
};

const normalizeExtractedText = (text) =>
  String(text || "")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const splitLongText = (text) => {
  if (text.length <= CHUNK_CHARS) return [text];
  const pieces = [];
  const step = CHUNK_CHARS - CHUNK_OVERLAP;
  for (let start = 0; start < text.length; start += step) {
    pieces.push(text.slice(start, start + CHUNK_CHARS).trim());
    if (start + CHUNK_CHARS >= text.length) break;
  }
  return pieces.filter(Boolean);
};

const splitPageTextIntoChunks = (pageText) => {
  const normalized = normalizeExtractedText(pageText);

  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n\n+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .flatMap(splitLongText);

  const chunks = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (current && `${current}\n\n${paragraph}`.length > CHUNK_CHARS) {
      chunks.push(current.trim());
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }

  if (current) chunks.push(current.trim());
  return chunks;
};

export const splitChunksWithPages = (text) => {
  const normalizedInput = String(text || "").replace(/\r/g, "");
  const pageBlocks = normalizedInput
    .split(/\f+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const pages = pageBlocks.length > 0 ? pageBlocks : [normalizedInput];
  const chunks = [];

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const pageNumber = pageIndex + 1;
    const pageChunks = splitPageTextIntoChunks(pages[pageIndex]);

    for (const content of pageChunks) {
      chunks.push({
        content,
        pageStart: pageNumber,
        pageEnd: pageNumber,
      });

      if (chunks.length >= MAX_CHUNKS_PER_DOC) {
        return chunks;
      }
    }
  }

  return chunks;
};

export const resolveDocumentStoragePath = async (document) => {
  if (!document) return null;

  if (document.storage_path && fs.existsSync(document.storage_path)) {
    return document.storage_path;
  }

  const fileName = path.basename(document.storage_path || "");
  const fallbackPath = fileName ? path.join(uploadRoot, fileName) : "";

  if (!fallbackPath || !fs.existsSync(fallbackPath)) {
    return null;
  }

  await safeExecute(
    `UPDATE documents SET storage_path = ? WHERE document_id = ?`,
    [fallbackPath, document.document_id],
  );

  return fallbackPath;
};

export const assertOwendDocument = async (documentId, userId) => {
  const rows = await safeExecute(
    `SELECT document_id, user_id, title, mime_type, storage_path, byte_size, status, error_message, created_at, updated_at
     FROM documents WHERE document_id = ? AND user_id = ? LIMIT 1`,
    [documentId, userId],
  );

  if (!rows.length) throw new NotFoundError("Document not found");

  const document = rows[0];
  const resolvedPath = await resolveDocumentStoragePath(document);
  if (resolvedPath) {
    document.storage_path = resolvedPath;
  }

  return document;
};

export const listDocumentsUserService = async (userId) => {
  return safeExecute(
    `SELECT document_id, title, mime_type, byte_size, status, error_message, created_at, updated_at
     FROM documents WHERE user_id = ? ORDER BY created_at DESC`,
    [userId],
  );
};

export const getDocumentMetaService = async ({ documentId, userId }) => {
  const document = await assertOwendDocument(documentId, userId);

  const [{ chunk_count = 0 } = {}] = await safeExecute(
    `SELECT COUNT(*) AS chunk_count FROM document_chunks WHERE document_id = ?`,
    [documentId],
  );

  return { ...document, chunkCount: Number(chunk_count) };
};

const sha256 = (buffer) =>
  crypto.createHash("sha256").update(buffer).digest("hex");

const isUnknownColumnError = (error) =>
  error?.code === "ER_BAD_FIELD_ERROR" ||
  /Unknown column/i.test(error?.message || "");

// Finds an earlier, non-failed upload of the same file by this user. Rows from
// before the content_sha256 column are hashed once here and backfilled.
const findDuplicateDocument = async (userId, hash) => {
  let rows;
  let hasHashColumn = true;
  try {
    rows = await safeExecute(
      `SELECT document_id, storage_path, content_sha256 FROM documents
       WHERE user_id = ? AND status <> 'failed'
         AND (content_sha256 = ? OR content_sha256 IS NULL)`,
      [userId, hash],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) throw error;
    // Migration 011 not applied yet: compare against the stored files.
    hasHashColumn = false;
    rows = await safeExecute(
      `SELECT document_id, storage_path FROM documents
       WHERE user_id = ? AND status <> 'failed'`,
      [userId],
    );
  }

  for (const row of rows) {
    if (row.content_sha256) {
      if (row.content_sha256 === hash) return row;
      continue;
    }
    const existingPath = await resolveDocumentStoragePath(row);
    if (!existingPath) continue;
    const existingHash = sha256(await fs.promises.readFile(existingPath));
    if (hasHashColumn) {
      await safeExecute(
        `UPDATE documents SET content_sha256 = ? WHERE document_id = ?`,
        [existingHash, row.document_id],
      );
    }
    if (existingHash === hash) return row;
  }
  return null;
};

const insertDocumentRow = async ({ userId, title, file, hash }) => {
  try {
    return await safeExecute(
      `INSERT INTO documents (user_id, title, mime_type, storage_path, byte_size, content_sha256, status)
       VALUES (?, ?, 'application/pdf', ?, ?, ?, 'processing')`,
      [userId, title, file.path, file.size, hash],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) throw error;
    return safeExecute(
      `INSERT INTO documents (user_id, title, mime_type, storage_path, byte_size, status)
       VALUES (?, ?, 'application/pdf', ?, ?, 'processing')`,
      [userId, title, file.path, file.size],
    );
  }
};

const extractPdfText = async (fileBuffer) => {
  if (fileBuffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new BadRequestError("The uploaded file is not a valid PDF");
  }
  let parser;
  try {
    parser = new PDFParse({ data: fileBuffer });
    const parsed = await parser.getText();
    return parsed.text;
  } catch {
    throw new BadRequestError("The PDF could not be read");
  } finally {
    await parser?.destroy().catch(() => {});
  }
};

export const createDocumentFromUploadService = async ({ userId, file }) => {
  if (!file) throw new BadRequestError("A PDF file is required");

  let documentId;
  try {
    const [{ count }] = await safeExecute(
      `SELECT COUNT(*) AS count FROM documents WHERE user_id = ?`,
      [userId],
    );
    if (Number(count) >= MAX_PDFS_PER_USER) {
      throw new BadRequestError(
        `You can keep up to ${MAX_PDFS_PER_USER} PDFs. Delete one to upload another.`,
      );
    }

    const fileBuffer = await fs.promises.readFile(file.path);
    const hash = sha256(fileBuffer);
    if (await findDuplicateDocument(userId, hash)) {
      throw new BadRequestError("This PDF has already been uploaded.");
    }

    // Validate the text before any row exists or any embedding is paid for.
    const text = await extractPdfText(fileBuffer);
    if (normalizeExtractedText(text).length < MIN_TEXT_CHARS) {
      throw new BadRequestError("The PDF does not contain enough readable text");
    }
    const chunks = splitChunksWithPages(text);
    if (!chunks.length)
      throw new BadRequestError("The PDF does not contain readable text");

    const title = path
      .basename(file.originalname, path.extname(file.originalname))
      .slice(0, 512);
    const result = await insertDocumentRow({
      userId,
      title: title || "Document",
      file,
      hash,
    });
    documentId = result.insertId;

    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index];
      const chunkResult = await safeExecute(
        `INSERT INTO document_chunks (document_id, chunk_index, content, page_start, page_end)
         VALUES (?, ?, ?, ?, ?)`,
        [documentId, index, chunk.content, chunk.pageStart, chunk.pageEnd],
      );

      const chunkId = chunkResult.insertId;
      const embedding = await generateQuestionEmbedding(
        chunk.content,
        chunk.content,
      );

      await safeExecute(
        `INSERT INTO document_chunk_vectors (chunk_id, source_text, embedding, status)
         VALUES (?, ?, ?, 'ready')`,
        [chunkId, chunk.content, JSON.stringify(embedding)],
      );
    }

    await safeExecute(
      `UPDATE documents SET status = 'ready', error_message = NULL WHERE document_id = ?`,
      [documentId],
    );

    return getDocumentMetaService({ documentId, userId });
  } catch (error) {
    if (!documentId) {
      // Rejected before a row was saved: nothing points at the file.
      await fs.promises.unlink(file.path).catch(() => {});
      if (error instanceof BadRequestError) throw error;
      throw new ServiceUnavailableError("Unable to process the PDF document");
    }

    console.error(`[rag] document ${documentId} processing failed`, error);
    await safeExecute(
      `UPDATE documents SET status = 'failed', error_message = ? WHERE document_id = ?`,
      ["Document processing failed", documentId],
    ).catch(() => {});

    throw new ServiceUnavailableError("Unable to process the PDF document");
  }
};

const retrieveDocumentChunks = async ({
  documentId,
  userId,
  query,
  k = DEFAULT_K,
}) => {
  await assertOwendDocument(documentId, userId);
  const queryEmbedding = await generateQuestionQueryEmbedding(query);

  const rows = await safeExecute(
    `SELECT dc.chunk_id, dc.chunk_index, dc.content, dc.page_start, dc.page_end, dcv.embedding
     FROM document_chunks dc
     INNER JOIN document_chunk_vectors dcv ON dcv.chunk_id = dc.chunk_id
     WHERE dc.document_id = ? AND dcv.status = 'ready'
     ORDER BY dc.chunk_index ASC`,
    [documentId],
  );

  const excerpts = rows
    .map((row) => {
      const similarity = cosineSimilarity(
        queryEmbedding,
        parseStoredEmbedding(row.embedding),
      );
      return {
        chunkId: row.chunk_id,
        chunkIndex: row.chunk_index,
        content: row.content,
        pageStart: row.page_start,
        pageEnd: row.page_end,
        page_end: row.page_end,
        similarity: Number(similarity.toFixed(4)),
      };
    })
    .filter((item) => item.similarity >= DEFAULT_THRESHOLD)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k);

  return excerpts;
};

export const searchInDocumentService = async ({
  documentId,
  userId,
  query,
  k,
}) => {
  return retrieveDocumentChunks({
    documentId,
    userId,
    query,
    k: k || DEFAULT_K,
  });
};

export const queryDocumentService = async ({
  documentId,
  userId,
  query,
  history = [],
}) => {
  const excerpts = await retrieveDocumentChunks({
    documentId,
    userId,
    query,
    k: DEFAULT_K,
  });
  const result = await generateRagDocumentAnswer({
    query,
    context: excerpts,
    history,
  });

  return { ...result, sources: excerpts };
};

export const queryDocumentStreamService = async ({
  documentId,
  userId,
  query,
  history = [],
  onToken,
}) => {
  const excerpts = await retrieveDocumentChunks({
    documentId,
    userId,
    query,
    k: DEFAULT_K,
  });

  const result = await streamRagDocumentAnswer({
    query,
    context: excerpts,
    history,
    onToken,
  });

  return { ...result, sources: excerpts };
};

export const deleteDocumentService = async ({ documentId, userId }) => {
  const document = await assertOwendDocument(documentId, userId);

  await safeExecute(`DELETE FROM documents WHERE document_id = ?`, [
    documentId,
  ]);

  const resolvedPath = await resolveDocumentStoragePath(document);
  if (resolvedPath && fs.existsSync(resolvedPath)) {
    fs.unlinkSync(resolvedPath);
  }

  return { documentId, deleted: true };
};
