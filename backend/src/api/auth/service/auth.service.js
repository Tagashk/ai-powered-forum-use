import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { safeExecute } from "../../../../db/config.js";
import {
  BadRequestError,
  UnauthenticatedError,
} from "../../../utils/errors/index.js";
import {
  TOKEN_PURPOSES,
  consumeToken,
  issueToken,
} from "../authToken.service.js";
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
} from "../../../utils/mail/mailer.js";

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1d";

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is required");
}

const normalizeEmail = (email) => email.trim().toLowerCase();

const isUnknownColumnError = (error) =>
  error?.code === "ER_BAD_FIELD_ERROR" ||
  /Unknown column/i.test(error?.message || "");

/**
 * Checks if a user exists by email.
 *
 * @param {string} email - The email to check.
 * @returns {Promise<boolean>} True if the user exists, false otherwise.
 */
export const checkUserExists = async (email) => {
  const normalizedEmail = normalizeEmail(email);
  const sql = "SELECT user_id FROM users WHERE email = ? LIMIT 1";
  const rows = await safeExecute(sql, [normalizedEmail]);
  return rows.length > 0;
};

/**
 * Registers a new user in the database.
 *
 * @param {Object} userData - The user data.
 * @param {string} userData.firstName - The first name.
 * @param {string} userData.lastName - The last name.
 * @param {string} userData.email - The email address.
 * @param {string} userData.password - The plain text password.
 * @returns {Promise<Object>} The created user object (without password).
 */
export const registerService = async ({
  firstName,
  lastName,
  email,
  password,
}) => {
  const normalizedEmail = normalizeEmail(email);
  const userExists = await checkUserExists(normalizedEmail);
  if (userExists) {
    throw new BadRequestError("User already exists with this email.");
  }

  // every time we call bcrypt.genSalt, it generates a new random salt string.
  const salt = await bcrypt.genSalt(10); // generates a unique random salt each call
  const hashedPassword = await bcrypt.hash(password, salt);
  const sql =
    "INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)";
  let result;
  try {
    result = await safeExecute(sql, [
      firstName,
      lastName,
      normalizedEmail,
      hashedPassword,
    ]);
  } catch (error) {
    if (error?.code === "ER_DUP_ENTRY") {
      throw new BadRequestError("User already exists with this email.");
    }
    throw error;
  }

  // Best effort: the account exists either way, and the user can ask for a
  // new link from /resend-verification.
  try {
    const verification = await issueToken({
      userId: result.insertId,
      purpose: TOKEN_PURPOSES.VERIFY_EMAIL,
    });
    await sendVerificationEmail({
      to: normalizedEmail,
      firstName,
      token: verification.token,
    });
  } catch (error) {
    console.error("[auth] could not send verification email", error);
  }

  return {
    id: result.insertId,
    firstName,
    lastName,
    email: normalizedEmail,
  };
};

/**
 * Authenticates a user and generates a JWT token.
 *
 * @param {Object} credentials - The login credentials.
 * @param {string} credentials.email - The user's email.
 * @param {string} credentials.password - The user's plain text password.
 * @returns {Promise<Object>} An object containing the user and token.
 * @throws {UnauthenticatedError} If authentication fails.
 */
export const loginService = async ({ email, password }) => {
  const normalizedEmail = normalizeEmail(email);
  let rows;

  try {
    rows = await safeExecute(
      "SELECT user_id, first_name, last_name, email, password_hash, role, account_status, suspended_until, token_version FROM users WHERE email = ? LIMIT 1",
      [normalizedEmail],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    rows = await safeExecute(
      "SELECT user_id, first_name, last_name, email, password_hash, role FROM users WHERE email = ? LIMIT 1",
      [normalizedEmail],
    );
  }

  if (rows.length === 0) {
    throw new UnauthenticatedError("Invalid email or password");
  }

  const user = rows[0];
  const isMatch = await bcrypt.compare(password, user.password_hash);

  if (!isMatch) {
    throw new UnauthenticatedError("Invalid email or password");
  }

  const accountStatus = user.account_status || "active";
  if (accountStatus === "banned") {
    throw new UnauthenticatedError("Your account has been banned");
  }

  if (accountStatus === "suspended") {
    const suspendedUntil = user.suspended_until
      ? new Date(user.suspended_until)
      : null;

    if (!suspendedUntil || suspendedUntil > new Date()) {
      throw new UnauthenticatedError("Your account is temporarily suspended");
    }

    await safeExecute(
      `UPDATE users
       SET account_status = 'active', suspended_until = NULL, suspension_reason = NULL
       WHERE user_id = ?`,
      [user.user_id],
    );
  }

  const payload = {
    id: user.user_id,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role || "user",
    tv: Number(user.token_version ?? 0),
  };

  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

  return {
    user: {
      id: user.user_id,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      role: user.role || "user",
      accountStatus,
    },
    token,
  };
};

/**
 * Retrieves the current user by ID.
 *
 * @param {number} userId - The ID of the user to retrieve.
 * @returns {Promise<Object>} The current user object.
 * @throws {UnauthenticatedError} If the user is not found.
 */
export const getCurrentUserService = async (userId) => {
  let rows;

  try {
    rows = await safeExecute(
      `SELECT user_id, first_name, last_name, email, role, account_status, suspended_until
       FROM users WHERE user_id = ? LIMIT 1`,
      [userId],
    );
  } catch (error) {
    if (!isUnknownColumnError(error)) {
      throw error;
    }

    rows = await safeExecute(
      `SELECT user_id, first_name, last_name, email, role
       FROM users WHERE user_id = ? LIMIT 1`,
      [userId],
    );
  }

  if (!rows.length) throw new UnauthenticatedError("Authentication invalid");

  const user = rows[0];
  return {
    id: user.user_id,
    firstName: user.first_name,
    lastName: user.last_name,
    email: user.email,
    role: user.role || "user",
    accountStatus: user.account_status || "active",
    suspendedUntil: user.suspended_until || null,
  };
};

/**
 * Verifies a user's email address.
 *
 * @param {Object} params - The parameters.
 * @param {string} params.token - The verification token.
 * @returns {Promise<void>}
 * @throws {BadRequestError} If the verification link is invalid or has expired.
 */
export const verifyEmailService = async ({ token }) => {
  const consumed = await consumeToken({
    token,
    purpose: TOKEN_PURPOSES.VERIFY_EMAIL,
  });
  if (!consumed)
    throw new BadRequestError(
      "This verification link is invalid or has expired.",
    );
  await safeExecute(
    "UPDATE users SET email_verified_at=COALESCE(email_verified_at, NOW()) WHERE user_id=?",
    [consumed.userId],
  );
};

/**
 * Resends the verification email to the user.
 *
 * @param {Object} params - The parameters.
 * @param {string} params.email - The user's email.
 * @returns {Promise<void>}
 */
export const resendVerificationService = async ({ email }) => {
  const [user] = await safeExecute(
    `SELECT user_id, first_name, email, account_status, email_verified_at
     FROM users WHERE email=? LIMIT 1`,
    [
      String(email || "")
        .trim()
        .toLowerCase(),
    ],
  );
  if (!user || user.email_verified_at || user.account_status === "banned")
    return;
  const result = await issueToken({
    userId: user.user_id,
    purpose: TOKEN_PURPOSES.VERIFY_EMAIL,
  });
  await sendVerificationEmail({
    to: user.email,
    firstName: user.first_name,
    token: result.token,
  });
};

/**
 * Requests a password reset for the user.
 *
 * @param {Object} params - The parameters.
 * @param {string} params.email - The user's email.
 * @returns {Promise<void>}
 */
export const requestPasswordResetService = async ({ email }) => {
  const [user] = await safeExecute(
    "SELECT user_id, first_name, email, account_status FROM users WHERE email=? LIMIT 1",
    [
      String(email || "")
        .trim()
        .toLowerCase(),
    ],
  );
  if (!user || user.account_status === "banned") return;
  const result = await issueToken({
    userId: user.user_id,
    purpose: TOKEN_PURPOSES.RESET_PASSWORD,
  });
  await sendPasswordResetEmail({
    to: user.email,
    firstName: user.first_name,
    token: result.token,
  });
};

/**
 * Resets the user's password.
 *
 * @param {Object} params - The parameters.
 * @param {string} params.token - The password reset token.
 * @param {string} params.password - The new plain text password.
 * @returns {Promise<void>}
 * @throws {BadRequestError} If the password reset link is invalid or has expired.
 */
export const resetPasswordService = async ({ token, password }) => {
  const consumed = await consumeToken({
    token,
    purpose: TOKEN_PURPOSES.RESET_PASSWORD,
  });
  if (!consumed)
    throw new BadRequestError(
      "This password reset link is invalid or has expired.",
    );
  const passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  await safeExecute(
    `UPDATE users
     SET password_hash=?, token_version=token_version+1,
         email_verified_at=COALESCE(email_verified_at, NOW())
     WHERE user_id=?`,
    [passwordHash, consumed.userId],
  );
};
