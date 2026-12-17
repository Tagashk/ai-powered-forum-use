import styles from "./Pagination.module.css";

function pageItems(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const items = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push("left");
  for (let page = start; page <= end; page += 1) items.push(page);
  if (end < total - 1) items.push("right");
  items.push(total);
  return items;
}

export default function Pagination({
  currentPage = 1,
  totalPages = 0,
  totalItems = 0,
  limit = 10,
  limitOptions = [10, 20, 50],
  isLoading = false,
  onChange,
  onLimitChange,
}) {
  if (totalItems <= 0 || (totalPages <= 1 && totalItems <= limitOptions[0]))
    return null;
  const safePage = Math.max(1, currentPage);
  const safeTotal = Math.max(1, totalPages);

  return (
    <nav
      className={styles.pagination}
      aria-label="Pagination"
      aria-busy={isLoading}
    >
      <div className={styles.summary}>
        <span>
          Page {safePage} of {safeTotal} · {totalItems} total
        </span>
        {onLimitChange && totalItems > Math.min(...limitOptions) && (
          <label>
            Items per page:
            <select
              value={String(limit)}
              disabled={isLoading}
              onChange={(event) => onLimitChange(Number(event.target.value))}
            >
              {limitOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {safeTotal > 1 && (
        <div className={styles.controls}>
          <button
            type="button"
            disabled={isLoading || safePage <= 1}
            onClick={() => onChange?.(safePage - 1)}
          >
            Previous
          </button>
          {pageItems(safePage, safeTotal).map((item) =>
            typeof item === "number" ? (
              <button
                key={item}
                type="button"
                className={item === safePage ? styles.active : ""}
                disabled={isLoading}
                aria-current={item === safePage ? "page" : undefined}
                onClick={() => onChange?.(item)}
              >
                {item}
              </button>
            ) : (
              <span key={item} aria-hidden>
                …
              </span>
            ),
          )}
          <button
            type="button"
            disabled={isLoading || safePage >= safeTotal}
            onClick={() => onChange?.(safePage + 1)}
          >
            Next
          </button>
        </div>
      )}
    </nav>
  );
}
