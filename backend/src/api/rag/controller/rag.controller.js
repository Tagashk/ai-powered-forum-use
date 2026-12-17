import { StatusCodes } from "http-status-codes";
import fs from "node:fs";
import { maxUploadMb } from "../rag.uplode.config.js";

import {
  listDocumentsUserService,
  getDocumentMetaService,
  createDocumentFromUploadService,
  deleteDocumentService,
  assertOwendDocument,
  searchInDocumentService,
  queryDocumentService,
  queryDocumentStreamService,
  resolveDocumentStoragePath,
} from "../service/rag.service.js";

export const createDocumentController = async (req, res, next) => {
  try {
    const data = await createDocumentFromUploadService({
      userId: req.user.id,
      file: req.file,
    });
    res.status(StatusCodes.CREATED).json({
      success: true,
      message: "Document uploaded and processed successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const listDocumentsController = async (req, res, next) => {
  try {
    const data = await listDocumentsUserService(req.user.id);
    res.status(StatusCodes.OK).json({
      success: true,
      message: "Documents retrieved successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getDocumentMetaController = async (req, res, next) => {
  try {
    const data = await getDocumentMetaService({
      documentId: req.params.documentId,
      userId: req.user.id,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const searchInDocumentController = async (req, res, next) => {
  try {
    const data = await searchInDocumentService({
      documentId: req.params.documentId,
      userId: req.user.id,
      query: req.query.query,
      k: req.query.k,
    });
    res
      .status(StatusCodes.OK)
      .json({ success: true, data, meta: { total: data.length } });
  } catch (error) {
    next(error);
  }
};

export const queryDocumentController = async (req, res, next) => {
  try {
    const data = await queryDocumentService({
      documentId: req.params.documentId,
      userId: req.user.id,
      query: req.body.query,
      history: req.body.history,
    });
    res.status(StatusCodes.OK).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const queryDocumentStreamController = async (req, res, next) => {
  try {
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");

    let streamedAnswer = "";

    const data = await queryDocumentStreamService({
      documentId: req.params.documentId,
      userId: req.user.id,
      query: req.body.query,
      history: req.body.history,
      onToken: (token) => {
        streamedAnswer += token;
        res.write(`${JSON.stringify({ type: "chunk", content: token })}\n`);
      },
    });

    res.write(
      `${JSON.stringify({
        type: "done",
        data: {
          ...data,
          answer: streamedAnswer || data.answer,
        },
      })}\n`,
    );
    return res.end();
  } catch (error) {
    if (!res.headersSent) {
      return next(error);
    }

    res.write(
      `${JSON.stringify({
        type: "error",
        message: error?.message || "Streaming failed",
      })}\n`,
    );
    return res.end();
  }
};

export const getDocumentFileController = async (req, res, next) => {
  try {
    const document = await assertOwendDocument(
      req.params.documentId,
      req.user.id,
    );

    const resolvedPath = await resolveDocumentStoragePath(document);

    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      return res
        .status(StatusCodes.NOT_FOUND)
        .json({ msg: "PDF file not found" });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${document.title.replace(/[^a-z0-9 ._-]/gi, "")}.pdf"`,
    );
    return res.sendFile(resolvedPath);
  } catch (error) {
    next(error);
  }
};

export const deleteDocumentController = async (req, res, next) => {
  try {
    const data = await deleteDocumentService({
      documentId: req.params.documentId,
      userId: req.user.id,
    });
    res
      .status(StatusCodes.OK)
      .json({ success: true, message: "Document deleted successfully", data });
  } catch (error) {
    next(error);
  }
};

export const createDocumentMulterErrorHandler = (error, req, res, next) => {
  if (error?.code === "LIMIT_FILE_SIZE") {
    return res
      .status(StatusCodes.BAD_REQUEST)
      .json({ msg: `PDF must be ${maxUploadMb} MB or smaller` });
  }
  return res
    .status(StatusCodes.BAD_REQUEST)
    .json({ msg: error?.message || "Invalid PDF upload" });
};
