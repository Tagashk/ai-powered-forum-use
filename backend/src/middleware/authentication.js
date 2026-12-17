import jwt from "jsonwebtoken";
import { UnauthenticatedError } from "../utils/errors/index.js";
import { safeExecute } from "../../db/config.js";

const JWT_SECRET = process.env.JWT_SECRET;

const isUnknownColumnError = (error) =>
  error?.code === "ER_BAD_FIELD_ERROR" ||
  /Unknown column/i.test(error?.message || "");

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is required");
}

export const authenticateUser = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(new UnauthenticatedError("Authentication invalid"));
  }

  const token = authHeader.split(" ")[1];

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    let rows;

    try {
      rows = await safeExecute(
        `SELECT user_id, first_name, last_name, role, account_status, suspended_until, token_version
         FROM users WHERE user_id = ? LIMIT 1`,
        [payload.id],
      );
    } catch (error) {
      if (!isUnknownColumnError(error)) {
        throw error;
      }

      rows = await safeExecute(
        `SELECT user_id, first_name, last_name, role
         FROM users WHERE user_id = ? LIMIT 1`,
        [payload.id],
      );
    }

    const [currentUser] = rows;

    if (!currentUser) {
      return next(new UnauthenticatedError("Authentication invalid"));
    }

    // A password reset bumps token_version, revoking tokens issued before it.
    // Tokens without a version predate this check and count as version 0.
    if (
      currentUser.token_version !== undefined &&
      Number(payload.tv ?? 0) !== Number(currentUser.token_version ?? 0)
    ) {
      return next(new UnauthenticatedError("Authentication invalid"));
    }

    const status = currentUser.account_status || "active";
    const suspendedUntil = currentUser.suspended_until
      ? new Date(currentUser.suspended_until)
      : null;

    if (status === "banned") {
      return next(new UnauthenticatedError("Your account has been banned"));
    }

    if (status === "suspended") {
      if (!suspendedUntil || suspendedUntil > new Date()) {
        return next(
          new UnauthenticatedError("Your account is temporarily suspended"),
        );
      }

      await safeExecute(
        `UPDATE users
         SET account_status = 'active', suspended_until = NULL, suspension_reason = NULL
         WHERE user_id = ?`,
        [currentUser.user_id],
      );
    }

    req.user = {
      id: currentUser.user_id,
      firstName: currentUser.first_name,
      lastName: currentUser.last_name,
      role: currentUser.role || "user",
    };

    next();
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return next(error);
    }

    if (
      error?.name === "JsonWebTokenError" ||
      error?.name === "TokenExpiredError"
    ) {
      return next(new UnauthenticatedError("Authentication invalid"));
    }

    return next(error);
  }
};

export const authorizeAdmin = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ msg: "Administrator access required" });
  }

  next();
};

export const authorizeModeratorOrAdmin = (req, res, next) => {
  if (!["moderator", "admin"].includes(req.user?.role)) {
    return res.status(403).json({ msg: "Moderator or admin access required" });
  }

  next();
};
