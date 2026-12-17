const parsePositiveInteger = (value, fallback) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return parsed;
};

const parseThreshold = (value, fallback) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return fallback;
  return parsed;
};

export const DEFAULT_RECOMMEND_K = parsePositiveInteger(
  process.env.RECOMMEND_K,
  5,
);

export const DEFAULT_RECOMMEND_THRESHOLD = parseThreshold(
  process.env.RECOMMEND_THRESHOLD,
  0.75,
);
