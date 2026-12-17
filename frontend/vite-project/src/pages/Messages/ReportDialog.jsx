import { useEffect, useRef, useState } from "react";
import { reportService } from "../../services/report/report.service.js";
import styles from "./Messages.module.css";

export default function ReportDialog({ target, conversationId, onClose }) {
  const dialog = useRef(null);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      previous?.focus();
    };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!reason || description.length > 1000) {
      setError("Choose a reason and keep details under 1,000 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await reportService.createReport({
        targetType: target.type,
        targetId: target.id,
        reason,
        description: description.trim(),
        conversationId,
      });
      setSent(true);
    } catch (requestError) {
      setError(
        requestError.response?.data?.msg ||
          requestError.response?.data?.message ||
          "Could not submit the report. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="report-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="report-title">
        Report {target.type === "user" ? "user" : "message"}
      </h2>
      {sent ? (
        <>
          <p role="status">Your report was submitted.</p>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <label htmlFor="report-reason">Reason</label>
          <select
            id="report-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
          >
            <option value="">Select a reason</option>
            <option value="spam">Spam</option>
            <option value="harassment">Harassment</option>
            <option value="inappropriate">Inappropriate</option>
            <option value="incorrect">Incorrect</option>
            <option value="duplicate">Duplicate</option>
            <option value="other">Other</option>
          </select>
          <label htmlFor="report-details">Details (optional)</label>
          <textarea
            id="report-details"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={1000}
            rows={4}
          />
          <small>{description.length}/1000</small>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={styles.primary} disabled={busy}>
              {busy ? "Submitting…" : "Submit report"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
