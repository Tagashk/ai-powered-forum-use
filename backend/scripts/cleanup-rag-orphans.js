import fs from "node:fs";
import path from "node:path";
import { uploadRoot } from "../src/api/rag/rag.uplode.config.js";
import { safeExecute } from "../db/config.js";

const shouldDelete = process.argv.includes("--delete");

const getMissingFileDocuments = async () => {
  const rows = await safeExecute(
    `SELECT document_id, user_id, title, storage_path, status
     FROM documents
     ORDER BY document_id ASC`,
    [],
  );

  return rows.filter((row) => {
    if (row.storage_path && fs.existsSync(row.storage_path)) return false;

    const fileName = path.basename(row.storage_path || "");
    const fallbackPath = fileName ? path.join(uploadRoot, fileName) : "";

    if (fallbackPath && fs.existsSync(fallbackPath)) {
      return false;
    }

    return true;
  });
};

const markMissingFileDocument = async (document) => {
  await safeExecute(
    `UPDATE documents
     SET status = 'failed',
         error_message = 'PDF file missing on disk'
     WHERE document_id = ?`,
    [document.document_id],
  );
};

const deleteDocumentCascade = async (document) => {
  await safeExecute(`DELETE FROM documents WHERE document_id = ?`, [
    document.document_id,
  ]);
};

const run = async () => {
  console.log("[cleanup-rag-orphans] Starting...");
  console.log(
    `[cleanup-rag-orphans] Mode: ${shouldDelete ? "delete" : "mark-failed"}`,
  );

  const missing = await getMissingFileDocuments();

  if (!missing.length) {
    console.log("[cleanup-rag-orphans] No orphaned document records found.");
    return;
  }

  console.log(
    `[cleanup-rag-orphans] Found ${missing.length} document(s) with missing files.`,
  );

  let processed = 0;
  for (const document of missing) {
    if (shouldDelete) {
      await deleteDocumentCascade(document);
      console.log(
        `[cleanup-rag-orphans] DELETED document_id=${document.document_id} title=\"${document.title}\"`,
      );
    } else {
      await markMissingFileDocument(document);
      console.log(
        `[cleanup-rag-orphans] MARKED document_id=${document.document_id} title=\"${document.title}\"`,
      );
    }
    processed += 1;
  }

  console.log(
    `[cleanup-rag-orphans] Done. processed=${processed} mode=${shouldDelete ? "delete" : "mark-failed"}`,
  );
};

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[cleanup-rag-orphans] Fatal error:", error);
    process.exit(1);
  });
