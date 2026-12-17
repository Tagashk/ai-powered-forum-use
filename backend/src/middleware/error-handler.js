import { StatusCodes } from "http-status-codes";
import { CustomAPIError } from "../utils/errors/index.js";

const GENERIC_MESSAGE = "Something went wrong. Please try again later.";

export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || StatusCodes.INTERNAL_SERVER_ERROR;
  // Client errors and the app's own error classes carry messages written for
  // users. Anything else that fails on the server may hold internal details.
  const userFacing = statusCode < 500 || err instanceof CustomAPIError;
  let message = (userFacing && err.message) || GENERIC_MESSAGE;

  if (err?.code === "ER_DUP_ENTRY") {
    statusCode = StatusCodes.BAD_REQUEST;
    message = "Duplicate value entered for a unique field.";
  }

  if (err?.code === "ECONNREFUSED" || err?.code?.startsWith?.("ER_")) {
    statusCode = StatusCodes.SERVICE_UNAVAILABLE;
    message =
      "A required service is temporarily unavailable. Please try again later.";
  }

  if (statusCode >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  return res.status(statusCode).json({
    success: false,
    msg: message,
  });
};
