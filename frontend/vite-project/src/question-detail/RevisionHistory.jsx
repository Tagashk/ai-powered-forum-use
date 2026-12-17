import { useState } from "react";
import { apiClient } from "../services/core/api.client.js";
import styles from "./RevisionHistory.module.css";

export default function RevisionHistory({ type, targetId, onRestored }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  const [against, setAgainst] = useState("current");
  const [comparison, setComparison] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const base = `/api/${type === "question" ? "questions" : "answers"}/${encodeURIComponent(targetId)}/revisions`;

  const load = async (nextPage) => {
    setBusy(true);
    setError("");
    try {
      const response = await apiClient.get(base, {
        params: { page: nextPage, limit: 20 },
      });
      setItems(response.data.data);
      setPage(nextPage);
      setSelected("");
      setAgainst("current");
      setComparison(null);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.msg ||
          "Could not load revision history.",
      );
    } finally {
      setBusy(false);
    }
  };
  const compare = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await apiClient.get(`${base}/${selected}/compare`, {
        params: { to: against },
      });
      setComparison(response.data.data);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.msg ||
          "Could not compare revisions.",
      );
    } finally {
      setBusy(false);
    }
  };
  const restore = async () => {
    if (
      !window.confirm(
        "Restore this revision? The current content will be saved in history.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const response = await apiClient.post(`${base}/${selected}/restore`);
      await onRestored();
      await load(1);
      setNotice(
        response.data.data?.embeddingStatus === "failed"
          ? "Restored, but question indexing failed."
          : "Revision restored.",
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.msg ||
          "Could not restore revision.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.history} aria-label={`${type} revision history`}>
      <button
        type="button"
        onClick={() => {
          setOpen(!open);
          if (!open) load(1);
        }}
      >
        {open ? "Hide history" : "Revision history"}
      </button>
      {open && (
        <div>
          <p>
            Previous versions are private to the author. Restoring saves the
            current content first.
          </p>
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {!items.length && !busy && <p>No revisions on this page.</p>}
          {items.length > 0 && (
            <>
              <label>
                Revision to inspect
                <select
                  value={selected}
                  onChange={(event) => {
                    setSelected(event.target.value);
                    setComparison(null);
                  }}
                >
                  <option value="">Select a revision</option>
                  {items.map((item) => (
                    <option key={item.revision_id} value={item.revision_id}>
                      #{item.revision_id} —{" "}
                      {new Date(item.created_at).toLocaleString()}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Compare with
                <select
                  value={against}
                  onChange={(event) => {
                    setAgainst(event.target.value);
                    setComparison(null);
                  }}
                >
                  <option value="current">Current version</option>
                  {items
                    .filter((item) => String(item.revision_id) !== selected)
                    .map((item) => (
                      <option key={item.revision_id} value={item.revision_id}>
                        #{item.revision_id} —{" "}
                        {new Date(item.created_at).toLocaleString()}
                      </option>
                    ))}
                </select>
              </label>
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={!selected || busy}
                  onClick={compare}
                >
                  Compare
                </button>
                <button
                  type="button"
                  disabled={!selected || busy}
                  onClick={restore}
                >
                  Restore selected
                </button>
              </div>
            </>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              disabled={page === 1 || busy}
              onClick={() => load(page - 1)}
            >
              Previous
            </button>
            <span>Page {page}</span>
            <button
              type="button"
              disabled={items.length < 20 || busy}
              onClick={() => load(page + 1)}
            >
              Next
            </button>
          </div>
          {comparison && (
            <div className={styles.comparison}>
              {[
                { label: "Selected revision", value: comparison.from },
                {
                  label:
                    against === "current"
                      ? "Current version"
                      : "Compared revision",
                  value: comparison.to,
                },
              ].map(({ label, value }) => (
                <div key={label}>
                  <h4>{label}</h4>
                  {type === "question" && (
                    <>
                      <strong>{value.title}</strong>
                      <p>Tags: {value.tags?.join(", ") || "None"}</p>
                    </>
                  )}
                  <pre>{value.content}</pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
