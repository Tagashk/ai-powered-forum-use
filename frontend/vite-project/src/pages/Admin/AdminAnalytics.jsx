import { useEffect, useState } from "react";
import { adminService } from "../../services/admin/admin.service.js";
import styles from "./AdminAnalytics.module.css";

const DAY = 86400000;
const today = () => new Date().toISOString().slice(0, 10);
const initialRange = () => ({
  startDate: new Date(Date.now() - 29 * DAY).toISOString().slice(0, 10),
  endDate: today(),
});

const metrics = [
  ["signups", "New users"],
  ["activeUsers", "Active authors"],
  ["questions", "Questions"],
  ["answers", "Answers"],
  ["unanswered", "Unanswered questions"],
];

function Chart({ rows, field, label }) {
  const max = Math.max(1, ...rows.map((row) => row[field]));
  return (
    <article className={styles.chart}>
      <h3>
        {label} <small>per UTC day</small>
      </h3>
      <div className={styles.chartScroll}>
        <div
          className={styles.bars}
          role="img"
          aria-label={`${label} by day; detailed values are in the table below`}
        >
          {rows.map((row) => (
            <div
              className={styles.barSlot}
              key={row.date}
              title={`${row.date}: ${row[field]}`}
            >
              <span
                className={styles.bar}
                style={{ height: `${(row[field] / max) * 100}%` }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className={styles.axis}>
        <span>{rows[0]?.date}</span>
        <span>
          Peak: {max === 1 && rows.every((row) => !row[field]) ? 0 : max}
        </span>
        <span>{rows.at(-1)?.date}</span>
      </div>
    </article>
  );
}

export default function AdminAnalytics() {
  const [draft, setDraft] = useState(initialRange);
  const [range, setRange] = useState(initialRange);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const result = await adminService.getAnalytics(range);
        if (!cancelled) setData(result);
      } catch (requestError) {
        if (!cancelled)
          setError(
            requestError.response?.data?.msg ||
              requestError.message ||
              "Unable to load analytics.",
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [range]);

  const apply = (event) => {
    event.preventDefault();
    const start = Date.parse(`${draft.startDate}T00:00:00Z`);
    const end = Date.parse(`${draft.endDate}T00:00:00Z`);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end < start ||
      (end - start) / DAY + 1 > 365
    ) {
      setError("Choose an ordered date range of at most 365 days.");
      return;
    }
    setRange({ ...draft });
  };

  return (
    <section className={styles.container} aria-labelledby="analytics-heading">
      <div className={styles.heading}>
        <div>
          <h2 id="analytics-heading">Forum analytics</h2>
          <p>Understand participation and content trends.</p>
        </div>
        <form className={styles.filters} onSubmit={apply}>
          <label>
            From (UTC)
            <input
              type="date"
              required
              value={draft.startDate}
              onChange={(event) =>
                setDraft({ ...draft, startDate: event.target.value })
              }
            />
          </label>
          <label>
            To (UTC)
            <input
              type="date"
              required
              value={draft.endDate}
              onChange={(event) =>
                setDraft({ ...draft, endDate: event.target.value })
              }
            />
          </label>
          <button type="submit">Apply range</button>
        </form>
      </div>
      <p className={styles.note}>
        Inclusive UTC dates, up to 365 days. Active authors are distinct people
        who posted a currently visible question or a currently visible answer to
        a visible question—not logins. Content and unanswered counts reflect
        current visibility, not historical snapshots; an answer from any date
        can make a question answered.
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className={styles.message}>Loading analytics…</p>
      ) : (
        !error &&
        data && (
          <>
            <p className={styles.period}>
              {data.startDate} – {data.endDate} UTC
            </p>
            <div className={styles.summary}>
              {metrics.map(([key, label]) => (
                <div key={key}>
                  <span>{label}</span>
                  <strong>{data.totals[key].toLocaleString()}</strong>
                </div>
              ))}
            </div>
            <p className={styles.note}>
              Active authors in the summary are distinct across the entire
              range; daily counts are distinct per day and cannot be summed.
            </p>
            <div className={styles.charts}>
              {metrics.slice(0, 4).map(([field, label]) => (
                <Chart
                  key={field}
                  rows={data.daily}
                  field={field}
                  label={label}
                />
              ))}
            </div>
            <section className={styles.topics}>
              <h3>
                Popular topics <small>visible questions created in range</small>
              </h3>
              {data.topics.length ? (
                <ol>
                  {data.topics.map((topic) => (
                    <li key={topic.name}>
                      <span>{topic.name}</span>
                      <strong>{topic.count}</strong>
                    </li>
                  ))}
                </ol>
              ) : (
                <p>No tagged questions in this range.</p>
              )}
            </section>
            <details className={styles.details}>
              <summary>View daily data</summary>
              <div className={styles.tableWrap}>
                <table>
                  <thead>
                    <tr>
                      <th>Date (UTC)</th>
                      {metrics.map(([, label]) => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.daily.map((row) => (
                      <tr key={row.date}>
                        <td>{row.date}</td>
                        {metrics.map(([key]) => (
                          <td key={key}>{row[key]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )
      )}
    </section>
  );
}
