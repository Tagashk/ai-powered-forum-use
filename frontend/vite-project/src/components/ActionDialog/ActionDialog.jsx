import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./ActionDialog.module.css";

export default function ActionDialog({ config, onClose }) {
  const {
    title,
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    busyLabel = "Working...",
    tone = "primary",
    fields = [],
    action,
  } = config;
  const [values, setValues] = useState(() =>
    Object.fromEntries(
      fields.map((field) => [field.name, String(field.defaultValue ?? "")]),
    ),
  );
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    const opener = document.activeElement;
    (fields.length
      ? dialogRef.current?.querySelector("input, select, textarea")
      : cancelRef.current
    )?.focus();
    return () => opener?.isConnected && opener.focus();
  }, [fields.length]);

  const cancel = () => !busy && onClose(null);
  const handleKeyDown = (event) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  };
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const nextErrors = {};
    fields.forEach((field) => {
      const value = String(values[field.name] ?? "").trim();
      if (field.confirmPhrase !== undefined && value !== field.confirmPhrase)
        nextErrors[field.name] =
          `Type ${field.confirmPhrase} exactly to confirm.`;
      else if (field.required && !value)
        nextErrors[field.name] = `${field.label || field.name} is required.`;
      else if (field.maxLength && value.length > field.maxLength)
        nextErrors[field.name] = `${field.label || field.name} is too long.`;
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    const cleaned = {};
    fields.forEach((field) => {
      const value = String(values[field.name] ?? "").trim();
      if (value)
        cleaned[field.name] = field.type === "number" ? Number(value) : value;
    });
    if (!action) {
      onClose(cleaned);
      return;
    }
    setBusy(true);
    setSubmitError("");
    try {
      await action(cleaned);
      onClose(cleaned);
    } catch (error) {
      setSubmitError(
        error?.message || "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className={styles.backdrop}
      onMouseDown={(event) => event.target === event.currentTarget && cancel()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="action-dialog-title"
        aria-describedby="action-dialog-message"
        className={styles.dialog}
        onKeyDown={handleKeyDown}
      >
        <h2 id="action-dialog-title">{title}</h2>
        {message && (
          <p id="action-dialog-message" className={styles.message}>
            {message}
          </p>
        )}
        <form onSubmit={handleSubmit} noValidate>
          {fields.map((field) => {
            const id = `action-${field.name}`;
            return (
              <div className={styles.field} key={field.name}>
                <label htmlFor={id}>{field.label}</label>
                {field.type === "textarea" ? (
                  <textarea
                    id={id}
                    value={values[field.name] ?? ""}
                    disabled={busy}
                    maxLength={field.maxLength}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [field.name]: event.target.value,
                      }))
                    }
                  />
                ) : field.type === "select" ? (
                  <select
                    id={id}
                    value={values[field.name] ?? ""}
                    disabled={busy}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [field.name]: event.target.value,
                      }))
                    }
                  >
                    <option value="">{field.placeholder || "Select..."}</option>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={id}
                    type={field.type === "number" ? "number" : "text"}
                    value={values[field.name] ?? ""}
                    disabled={busy}
                    maxLength={field.maxLength}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [field.name]: event.target.value,
                      }))
                    }
                  />
                )}
                {errors[field.name] && (
                  <span className={styles.error}>{errors[field.name]}</span>
                )}
              </div>
            );
          })}
          {submitError && (
            <p role="alert" className={styles.error}>
              {submitError}
            </p>
          )}
          <div className={styles.actions}>
            <button
              ref={cancelRef}
              type="button"
              disabled={busy}
              onClick={cancel}
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className={tone === "danger" ? styles.danger : styles.primary}
            >
              {busy ? busyLabel : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
