export const normalizePagination = (
  page,
  limit,
  { defaultPage = 1, defaultLimit = 20, maxLimit = 100 } = {},
) => {
  const normalizedPage = Math.max(1, Number(page) || defaultPage);
  const normalizedLimit = Math.min(
    maxLimit,
    Math.max(1, Number(limit) || defaultLimit),
  );

  return {
    page: normalizedPage,
    limit: normalizedLimit,
    offset: (normalizedPage - 1) * normalizedLimit,
  };
};
