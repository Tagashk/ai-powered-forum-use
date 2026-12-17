import crypto from "crypto";
import { safeExecute } from "../../../db/config.js";

export const TOKEN_PURPOSES = {
  VERIFY_EMAIL: "verify_email",
  RESET_PASSWORD: "reset_password",
};

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

export const issueToken = async ({
  userId,
  purpose,
  expiresInMinutes = 30,
}) => {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  await safeExecute(
    `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
     VALUES (?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE))`,
    [userId, purpose, tokenHash, expiresInMinutes],
  );
  return { token, expiresInMinutes };
};

// Marks the token used and returns its owner. The UPDATE is the claim: only
// one of two simultaneous requests can change used_at, so a link works once.
export const consumeToken = async (
  { token, purpose },
  execute = safeExecute,
) => {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const claimed = await execute(
    `UPDATE auth_tokens SET used_at=CURRENT_TIMESTAMP
     WHERE token_hash=? AND purpose=? AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP`,
    [tokenHash, purpose],
  );
  if (claimed.affectedRows !== 1) return null;
  const rows = await execute(
    "SELECT token_id, user_id FROM auth_tokens WHERE token_hash=? AND purpose=? LIMIT 1",
    [tokenHash, purpose],
  );
  if (!rows.length) return null;
  return { userId: rows[0].user_id, tokenId: rows[0].token_id };
};
