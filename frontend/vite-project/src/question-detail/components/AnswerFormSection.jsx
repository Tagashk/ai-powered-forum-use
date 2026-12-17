import { useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bold, Code2, Italic, Link2 } from "lucide-react";

import { answerService } from "../../services/answer/answer.service.js";
import {
  getFitStyleKey,
  MIN_ANSWER_LENGTH,
  normalizeAnswer,
} from "../answerUtils.js";
import { StatusMessages } from "./common.jsx";
import styles from "../question-detail.module.css";

const LINK_PLACEHOLDER = "https://example.com";

// Formatting toolbar: `marker` wraps the selection; the link button has none.
const TOOLBAR_BUTTONS = [
  { label: "Bold", title: "Bold", Icon: Bold, marker: "**" },
  { label: "Italic", title: "Italic", Icon: Italic, marker: "*" },
  { label: "Inline code", title: "Inline code", Icon: Code2, marker: "`" },
  { label: "Link", title: "Insert link", Icon: Link2, marker: null },
];

// "Your Answer": the answer editor, the AI fit check and posting.
// The draft text lives in the page so it survives the page reloading its data.
export default function AnswerFormSection({
  question,
  questionHash,
  isAuthenticated,
  isOwnQuestion,
  error,
  success,
  setError,
  setSuccess,
  answerText,
  setAnswerText,
  onAnswerPosted,
}) {
  const location = useLocation();
  const answerTextRef = useRef(null);
  const [isPosting, setIsPosting] = useState(false);
  const [isCheckingFit, setIsCheckingFit] = useState(false);
  const [fitFeedback, setFitFeedback] = useState(null);
  const isBusy = isPosting || isCheckingFit;

  const handleAnswerChange = (e) => {
    setAnswerText(e.target.value);
    setError("");
    setSuccess("");
    setFitFeedback(null);
  };

  const validateAnswer = () => {
    if (answerText.trim().length < MIN_ANSWER_LENGTH) {
      setError(
        `Your answer must be at least ${MIN_ANSWER_LENGTH} characters long.`,
      );
      return false;
    }

    return true;
  };

  const handlePostAnswer = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!validateAnswer()) return;

    if (isOwnQuestion) {
      setError(
        "This is your topic. You can refine the question or wait for someone in the community to respond.",
      );
      return;
    }

    if (question.isClosed) {
      setError("This question is closed and no longer accepts answers.");
      return;
    }

    try {
      setIsPosting(true);

      const response = await answerService.postAnswer(
        question.questionId,
        answerText.trim(),
      );

      await onAnswerPosted(normalizeAnswer(response?.answer ?? response));

      setAnswerText("");
      setFitFeedback(null);
      setSuccess("Your answer was posted successfully.");
    } catch (err) {
      setError(err.message || "Unable to post your answer.");
    } finally {
      setIsPosting(false);
    }
  };

  const handleCheckAnswerFit = async () => {
    setError("");
    setSuccess("");
    setFitFeedback(null);

    if (!validateAnswer()) return;

    if (isOwnQuestion) {
      setFitFeedback({
        level: "Weak",
        note: "This is your topic, so the answer fit check is not available. You can improve the question or let the community answer it.",
      });
      return;
    }

    try {
      setIsCheckingFit(true);

      const response = await answerService.assessAnswerFit(
        questionHash,
        answerText.trim(),
        `${question?.title || ""} ${question?.content || ""}`.trim(),
      );

      setFitFeedback(response?.data ?? response);
    } catch (err) {
      setError(err.message || "Unable to assess your answer.");
    } finally {
      setIsCheckingFit(false);
    }
  };

  // Wraps the selected text in markdown markers (or inserts a placeholder).
  const applyFormatting = (before, after = before) => {
    const textarea = answerTextRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? start;
    const selectedText = answerText.slice(start, end);

    const replacement = selectedText
      ? `${before}${selectedText}${after}`
      : `${before}text${after}`;

    setAnswerText(
      answerText.slice(0, start) + replacement + answerText.slice(end),
    );

    requestAnimationFrame(() => {
      textarea.focus();

      if (selectedText) {
        textarea.setSelectionRange(start + before.length, end + before.length);
      } else {
        const textStart = start + before.length;
        textarea.setSelectionRange(textStart, textStart + 4);
      }
    });
  };

  // Turns the selection into a markdown link and selects the URL to replace.
  const applyLink = () => {
    const textarea = answerTextRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? start;
    const selectedText = answerText.slice(start, end);
    const label = selectedText || "link text";
    const replacement = `[${label}](${LINK_PLACEHOLDER})`;

    setAnswerText(
      answerText.slice(0, start) + replacement + answerText.slice(end),
    );

    requestAnimationFrame(() => {
      textarea.focus();
      const urlStart = start + label.length + 3;
      textarea.setSelectionRange(urlStart, urlStart + LINK_PLACEHOLDER.length);
    });
  };

  let body;
  if (!isAuthenticated) {
    body = (
      <p className={styles.infoMessage}>
        Join the discussion by signing in.{" "}
        <Link to="/auth" state={{ from: location }}>
          Sign in
        </Link>
      </p>
    );
  } else if (isOwnQuestion) {
    body = (
      <p className={styles.infoMessage}>
        This is your topic, so you cannot post an answer to it. Feel free to
        add more details or update the question instead.
      </p>
    );
  } else if (question.isClosed) {
    body = (
      <p className={styles.infoMessage}>
        The author has closed this question, so it is no longer accepting
        answers.
      </p>
    );
  } else {
    body = (
      <form onSubmit={handlePostAnswer}>
        <label htmlFor="answerText">Write your answer</label>

        <div className={styles.answerEditor}>
          <div className={styles.answerToolbar} aria-label="Answer formatting">
            {TOOLBAR_BUTTONS.map(({ label, title, Icon, marker }) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                title={title}
                disabled={isBusy}
                onClick={() =>
                  marker ? applyFormatting(marker) : applyLink()
                }
                onMouseDown={(event) => event.preventDefault()}
              >
                <Icon size={15} />
              </button>
            ))}
          </div>

          <textarea
            ref={answerTextRef}
            id="answerText"
            value={answerText}
            onChange={handleAnswerChange}
            placeholder="Share your knowledge and help answer this question..."
            rows={8}
            disabled={isBusy}
          />
        </div>

        <small>
          Minimum {MIN_ANSWER_LENGTH} characters. {answerText.trim().length}{" "}
          characters entered.
        </small>

        <StatusMessages error={error} success={success} />

        {fitFeedback && (
          <div
            className={`${styles.fitPanel} ${
              styles[getFitStyleKey(fitFeedback.level)] || ""
            }`}
          >
            <h3>AI Answer Fit: {fitFeedback.level || "Feedback"}</h3>

            <p>{fitFeedback.note || "Your answer has been evaluated."}</p>
          </div>
        )}

        <div className={styles.formActions}>
          <button
            type="button"
            onClick={handleCheckAnswerFit}
            disabled={isBusy}
            className={styles.fitButton}
          >
            {isCheckingFit ? "Checking Answer..." : "✨ Check Answer Fit"}
          </button>

          <button type="submit" disabled={isBusy} className={styles.postButton}>
            {isPosting ? "Posting..." : "Post Answer"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <section className={styles.answerFormSection}>
      <h2>Your Answer</h2>
      {body}
    </section>
  );
}
