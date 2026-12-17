import { useEffect, useState } from "react";
import { Award, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { reputationService } from "../../services/reputation/reputation.service.js";
import styles from "./Leaderboard.module.css";

export default function Leaderboard() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ entries: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    reputationService
      .getLeaderboard({ page, limit: 20 })
      .then(
        (result) =>
          active &&
          setData({ entries: result.entries || [], meta: result.meta }),
      )
      .catch((requestError) => active && setError(requestError.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [page]);

  const changePage = (nextPage) => {
    setLoading(true);
    setPage(nextPage);
  };

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.trophy}>
          <Trophy size={22} />
        </span>
        <div>
          <p>Community recognition</p>
          <h1>Reputation leaderboard</h1>
          <span>
            Helpful contributions earn points; repeated votes do not create
            duplicate awards.
          </span>
        </div>
      </header>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <section className={styles.panel} aria-label="Top contributors">
        <div className={styles.panelHeading}>
          <h2>Top contributors</h2>
          <span>Public profile information only</span>
        </div>
        {loading ? (
          <div className={styles.empty} role="status">
            Loading leaderboard…
          </div>
        ) : data.entries.length ? (
          <ol className={styles.list}>
            {data.entries.map((entry) => (
              <li key={entry.userId}>
                <span className={styles.rank}>{entry.rank}</span>
                <span className={styles.avatar} aria-hidden>
                  {`${entry.firstName?.[0] || "U"}${entry.lastName?.[0] || ""}`.toUpperCase()}
                </span>
                <Link
                  className={styles.name}
                  to={`/users/${encodeURIComponent(entry.userId)}`}
                >
                  {entry.firstName} {entry.lastName}
                </Link>
                <span className={styles.points}>
                  <Award size={16} /> {entry.reputation} pts
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div className={styles.empty}>
            No contributors to rank yet. Start by sharing helpful answers.
          </div>
        )}
        <div className={styles.pagination}>
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => changePage(page - 1)}
          >
            Previous
          </button>
          <span>
            Page {page}
            {data.meta?.totalPages ? ` of ${data.meta.totalPages}` : ""}
          </span>
          <button
            type="button"
            disabled={!data.meta?.hasNextPage || loading}
            onClick={() => changePage(page + 1)}
          >
            Next
          </button>
        </div>
      </section>
    </main>
  );
}
