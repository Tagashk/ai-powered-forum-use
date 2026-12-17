import { TooManyRequestsError } from "../../utils/errors/index.js";

const DEFAULT_LIMIT = 20;
const DEFAULT_WINDOW_MS = 10 * 60 * 1000;

const positiveNumber = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

export const createChatRateLimiter = ({
  limit = positiveNumber(process.env.CHAT_RATE_LIMIT_MAX, DEFAULT_LIMIT),
  windowMs = positiveNumber(
    process.env.CHAT_RATE_LIMIT_WINDOW_MS,
    DEFAULT_WINDOW_MS,
  ),
  now = Date.now,
  message = (seconds) =>
    `You are sending messages too quickly. Please wait ${seconds} seconds and try again.`,
  // Which bucket a request counts against; an empty key skips the limit.
  keyFor = (req) => req.user?.id,
} = {}) => {
  const hits = new Map();
  let lastSweep = now();
  const sweep = (current) => {
    if (current - lastSweep < windowMs) return;
    lastSweep = current;
    for (const [key, times] of hits) {
      if (times[times.length - 1] <= current - windowMs) hits.delete(key);
    }
  };

  return (req, res, next) => {
    const current = now();
    sweep(current);
    const key = String(keyFor(req) ?? "");
    if (!key) return next();
    const times = (hits.get(key) || []).filter(
      (time) => time > current - windowMs,
    );
    if (times.length >= limit) {
      hits.set(key, times);
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((times[0] + windowMs - current) / 1000),
      );
      res.set("Retry-After", String(retryAfterSeconds));
      return next(new TooManyRequestsError(message(retryAfterSeconds)));
    }
    times.push(current);
    hits.set(key, times);
    return next();
  };
};

export const chatRateLimit = createChatRateLimiter();
