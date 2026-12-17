import { createChatRateLimiter } from "../chat/chat.rateLimit.js";

const MINUTE = 60 * 1000;
const tooMany = (seconds) =>
  `Too many attempts. Please wait ${seconds} seconds and try again.`;

const byIp = (req) => `ip:${req.ip}`;
// Run after validation, so the email is already normalized.
const byEmail = (req) =>
  typeof req.body?.email === "string" && req.body.email
    ? `email:${req.body.email.toLowerCase()}`
    : "";

const limiter = (limit, windowMs, keyFor) =>
  createChatRateLimiter({ limit, windowMs, keyFor, message: tooMany });

// Password guessing: cap per client and per targeted account.
export const loginIpLimit = limiter(20, 15 * MINUTE, byIp);
export const loginEmailLimit = limiter(10, 15 * MINUTE, byEmail);

// Account creation.
export const registerIpLimit = limiter(5, 60 * MINUTE, byIp);

// Routes that send email: stop flooding any one inbox, from any IP.
export const emailSendIpLimit = limiter(10, 15 * MINUTE, byIp);
export const emailSendAddressLimit = limiter(3, 60 * MINUTE, byEmail);

// Token guessing on verify/reset links.
export const tokenIpLimit = limiter(20, 15 * MINUTE, byIp);
