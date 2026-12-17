import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

// RAG_UPLOAD_DIR may be absolute or relative to backend/. Point it outside the
// deployed code on hosts that replace the app folder on every deploy.
export const uploadRoot = path.resolve(
  BACKEND_ROOT,
  process.env.RAG_UPLOAD_DIR?.trim() || "uploads/rag",
);

fs.mkdirSync(uploadRoot, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadRoot),
  filename: (_req, file, cb) => {
    const safeBase = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-z0-9-_]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    cb(null, `${Date.now()}-${safeBase || "document"}.pdf`);
  },
});

const configuredMb = Number(process.env.RAG_MAX_UPLOAD_MB);
export const maxUploadMb =
  Number.isFinite(configuredMb) && configuredMb > 0 ? configuredMb : 20;

const PDF_MIME_TYPES = new Set(["application/pdf", "application/x-pdf"]);

export const ragPdfUpload = multer({
  storage,
  limits: { fileSize: Math.floor(maxUploadMb * 1024 * 1024), files: 1 },
  fileFilter: (_req, file, cb) => {
    // The service also checks the %PDF- signature of the saved bytes.
    const isPdfMime = PDF_MIME_TYPES.has(file.mimetype);
    const isPdfName = path.extname(file.originalname).toLowerCase() === ".pdf";
    if (!isPdfMime || !isPdfName) {
      return cb(new Error("Only PDF documents are allowed"));
    }
    cb(null, true);
  },
});
