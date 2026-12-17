import { useState } from "react";

import { reportService } from "../../services/report/report.service.js";

const VALID_REASONS = [
  "spam",
  "harassment",
  "inappropriate",
  "incorrect",
  "duplicate",
  "other",
];

// Reports a question or answer to the moderators.
export function useReport({ setError, setSuccess }) {
  const [isReporting, setIsReporting] = useState(false);

  const report = async ({ targetType, targetId }) => {
    const reason = window.prompt(
      "Report reason (spam, harassment, inappropriate, incorrect, duplicate, or other):",
      "inappropriate",
    );

    if (!reason) return;

    const normalizedReason = reason.trim().toLowerCase();

    if (!VALID_REASONS.includes(normalizedReason)) {
      setError("Choose a valid report reason.");
      return;
    }

    const description = window.prompt("Optional report description:", "") ?? "";

    try {
      setIsReporting(true);
      setError("");
      await reportService.createReport({
        targetType,
        targetId,
        reason: normalizedReason,
        description,
      });
      setSuccess("Report submitted for review.");
    } catch (err) {
      setError(err.message || "Unable to submit report.");
    } finally {
      setIsReporting(false);
    }
  };

  return { isReporting, report };
}
