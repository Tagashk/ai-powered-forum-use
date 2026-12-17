import express from "express";
import { authenticateUser } from "../../../middleware/authentication.js";
import { ragPdfUpload } from "../rag.uplode.config.js";

import {
  listDocumentsController,
  createDocumentController,
  getDocumentFileController,
  getDocumentMetaController,
  searchInDocumentController,
  queryDocumentController,
  queryDocumentStreamController,
  deleteDocumentController,
  createDocumentMulterErrorHandler,
} from "../controller/rag.controller.js";

import {
  documentIdPramValidation,
  searchInDocumentValidation,
  queryDocumentBodyValidation,
} from "../validation/rag.validation.js";

const router = express.Router();

router.use(authenticateUser);

const uploadSinglePdf = (req, res, next) => {
  ragPdfUpload.single("file")(req, res, (error) => {
    if (error) return createDocumentMulterErrorHandler(error, req, res, next);
    next();
  });
};

router.post("/documents", uploadSinglePdf, createDocumentController);
router.get("/documents", listDocumentsController);
router.get(
  "/documents/:documentId",
  documentIdPramValidation,
  getDocumentMetaController,
);
router.get(
  "/documents/:documentId/file",
  documentIdPramValidation,
  getDocumentFileController,
);
router.get(
  "/documents/:documentId/search",
  searchInDocumentValidation,
  searchInDocumentController,
);
router.post(
  "/documents/:documentId/query",
  queryDocumentBodyValidation,
  queryDocumentController,
);
router.post(
  "/documents/:documentId/query/stream",
  queryDocumentBodyValidation,
  queryDocumentStreamController,
);
router.delete(
  "/documents/:documentId",
  documentIdPramValidation,
  deleteDocumentController,
);

export default router;
