export const PAGE_SIZE_OPTIONS = [10, 20, 50];
export const DEFAULT_PAGE_SIZE = PAGE_SIZE_OPTIONS[0];

export function parsePage(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

export function parseLimit(value) {
  const parsed = Number.parseInt(value, 10);
  return PAGE_SIZE_OPTIONS.includes(parsed) ? parsed : DEFAULT_PAGE_SIZE;
}

export function visibleControls({
  totalItems = 0,
  totalPages = 0,
  limitOptions = PAGE_SIZE_OPTIONS,
  canChangeLimit = true,
} = {}) {
  const showPages = totalPages > 1;
  const showLimit =
    canChangeLimit &&
    Array.isArray(limitOptions) &&
    limitOptions.length > 0 &&
    totalItems > Math.min(...limitOptions);
  return {
    showPages,
    showLimit,
    visible: totalItems > 0 && (showPages || showLimit),
  };
}

export function lastPageFor(totalItems, limit) {
  const items = Math.max(0, Number(totalItems) || 0);
  return Math.max(1, Math.ceil(items / parseLimit(limit)));
}

export function withPageParams(
  params,
  { page, limit, pageKey = "page", limitKey = "limit" },
) {
  const next = new URLSearchParams(params);
  if (page === undefined || page <= 1) next.delete(pageKey);
  else next.set(pageKey, String(page));
  if (limit !== undefined) {
    if (limit === DEFAULT_PAGE_SIZE) next.delete(limitKey);
    else next.set(limitKey, String(limit));
  }
  return next;
}
