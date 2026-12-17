import fs from "node:fs";
import path from "node:path";
import { PDFParse } from "pdf-parse";
import { safeExecute } from "../db/config.js";
import { generateQuestionEmbedding } from "../src/api/question/service/geminiTextCoach.service.js";
import { uploadRoot } from "../src/api/rag/rag.uplode.config.js";

const normalizeExtractedText = (text) =>
  String(text || "")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const splitPageTextIntoChunks = (pageText) => {
  const normalized = normalizeExtractedText(pageText);
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n\n+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const chunks = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (current && `${current}\n\n${paragraph}`.length > 1400) {
      chunks.push(current.trim());
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }

  if (current) chunks.push(current.trim());
  return chunks;
};

const splitChunksWithPages = (text) => {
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

      if (chunks.length >= 500) {
        return chunks;
      }
    }
  }

  return chunks;
};

const getTargetDocuments = async () => {
  return safeExecute(
    `SELECT DISTINCT d.document_id, d.storage_path, d.title
     FROM documents d
     INNER JOIN document_chunks dc ON dc.document_id = d.document_id
     WHERE dc.page_start IS NULL OR dc.page_end IS NULL
     ORDER BY d.document_id ASC`,
    [],
  );
};

const processDocument = async (document) => {
  const {
    document_id: documentId,
    storage_path: storagePath,
    title,
  } = document;

  let resolvedStoragePath = storagePath;

  if (!resolvedStoragePath || !fs.existsSync(resolvedStoragePath)) {
    const fileName = path.basename(storagePath || "");
    const fallbackPath = fileName ? path.join(uploadRoot, fileName) : "";

    if (fallbackPath && fs.existsSync(fallbackPath)) {
      resolvedStoragePath = fallbackPath;
      await safeExecute(
        `UPDATE documents SET storage_path = ? WHERE document_id = ?`,
        [resolvedStoragePath, documentId],
      );
    } else {
      throw new Error("PDF file missing on disk");
    }
  }

  await safeExecute(
    `UPDATE documents
     SET status = 'processing', error_message = NULL
     WHERE document_id = ?`,
    [documentId],
  );

  const parser = new PDFParse({ data: fs.readFileSync(resolvedStoragePath) });
  const parsed = await parser.getText();
  await parser.destroy();

  const chunks = splitChunksWithPages(parsed.text);
  if (!chunks.length) {
    throw new Error("The PDF does not contain readable text");
  }

  await safeExecute(`DELETE FROM document_chunks WHERE document_id = ?`, [
    documentId,
  ]);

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
    `UPDATE documents
     SET status = 'ready', error_message = NULL
     WHERE document_id = ?`,
    [documentId],
  );

  return {
    documentId,
    title,
    chunkCount: chunks.length,
  };
};

const run = async () => {
  console.log("[backfill-rag-page-ranges] Starting...");

  const targets = await getTargetDocuments();
  if (!targets.length) {
    console.log("[backfill-rag-page-ranges] No documents need backfill.");
    return;
  }

  console.log(
    `[backfill-rag-page-ranges] Found ${targets.length} document(s) to process.`,
  );

  let successCount = 0;
  let failureCount = 0;

  for (const document of targets) {
    try {
      const result = await processDocument(document);
      successCount += 1;
      console.log(
        `[backfill-rag-page-ranges] OK document_id=${result.documentId} chunks=${result.chunkCount} title=\"${result.title}\"`,
      );
    } catch (error) {
      failureCount += 1;
      await safeExecute(
        `UPDATE documents
         SET status = 'failed', error_message = ?
         WHERE document_id = ?`,
        [error.message || "Backfill failed", document.document_id],
      );
      console.error(
        `[backfill-rag-page-ranges] FAIL document_id=${document.document_id}: ${error.message}`,
      );
    }
  }

  console.log(
    `[backfill-rag-page-ranges] Done. success=${successCount} failed=${failureCount}`,
  );
};

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[backfill-rag-page-ranges] Fatal error:", error);
    process.exit(1);
  });
