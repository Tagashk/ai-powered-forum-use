import { createChatRateLimiter } from "../chat/chat.rateLimit.js";

const DEFAULT_LIMIT = 60;
const DEFAULT_WINDOW_MS = 10 * 60 * 1000;

const positiveNumber = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

export const createTranslationRateLimiter = (options = {}) =>
  createChatRateLimiter({
    limit: positiveNumber(
      process.env.TRANSLATION_RATE_LIMIT_MAX,
      DEFAULT_LIMIT,
    ),
    windowMs: positiveNumber(
      process.env.TRANSLATION_RATE_LIMIT_WINDOW_MS,
      DEFAULT_WINDOW_MS,
    ),
    message: (seconds) =>
      `You are translating too quickly. Please wait ${seconds} seconds and try again.`,
    ...options,
  });

export const translationRateLimit = createTranslationRateLimiter();
