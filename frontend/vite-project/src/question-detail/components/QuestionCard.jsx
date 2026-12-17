import { Link, useLocation } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { MessageSquare, Share2 } from "lucide-react";

import RevisionHistory from "../RevisionHistory.jsx";
import QuestionEditForm from "./QuestionEditForm.jsx";
import {
  AuthorName,
  BookmarkButton,
  FollowButton,
  ReactionBar,
  ReportButton,
  StatusMessages,
} from "./common.jsx";
import styles from "../question-detail.module.css";

// The question itself: content, author, tags, owner tools and actions.
export default function QuestionCard({
  question,
  questionHash,
  owner,
  translatedQuestion,
  isAuthenticated,
  isOwnQuestion,
  answerCount,
  follow,
  bookmarks,
  reports,
  onReact,
  onRestored,
  error,
  success,
  setError,
  setSuccess,
}) {
  const location = useLocation();

  const handleShare = async () => {
    const shareData = {
      title: question?.title || "Forum question",
      text: question?.content || "",
      url: window.location.href,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        setSuccess("Question link copied to clipboard.");
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        setError("Unable to share this question.");
      }
    }
  };

  return (
    <section className={styles.questionCard}>
      <div className={styles.questionHeader}>
        <span className={styles.category}>Question</span>
        {question.isClosed && (
          <span className={styles.closedBadge}>Closed</span>
        )}

        <span className={styles.date}>
          {question.createdAt
            ? new Date(question.createdAt).toLocaleDateString()
            : ""}
        </span>
      </div>

      {owner.isEditing ? (
        <QuestionEditForm owner={owner} />
      ) : (
        <>
          <h1>{translatedQuestion?.title || question.title}</h1>

          <div className={styles.questionContent}>
            <ReactMarkdown>
              {translatedQuestion?.content || question.content || ""}
            </ReactMarkdown>
          </div>
        </>
      )}

      <div className={styles.author}>
        Asked by{" "}
        <strong>
          <AuthorName userId={question.userId} name={question.authorName} />
        </strong>
        <FollowButton userId={question.userId} follow={follow} />
      </div>

      {!owner.isEditing && question.tags?.length > 0 && (
        <div className={styles.questionTags} aria-label="Question topics">
          {question.tags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      )}

      {isOwnQuestion && !owner.isEditing && (
        <div id="question-owner-actions" className={styles.questionOwnerActions}>
          <button
            type="button"
            onClick={owner.startEdit}
            disabled={owner.isUpdating}
          >
            Edit question
          </button>
          <button
            type="button"
            onClick={owner.toggleClosed}
            disabled={owner.isUpdating}
          >
            {question.isClosed ? "Reopen question" : "Close question"}
          </button>
          <button
            type="button"
            className={styles.deleteQuestionButton}
            onClick={owner.remove}
            disabled={owner.isUpdating}
          >
            Delete question
          </button>
        </div>
      )}

      {isOwnQuestion && (
        <RevisionHistory
          type="question"
          targetId={questionHash}
          onRestored={onRestored}
        />
      )}

      <StatusMessages error={error} success={success} />

      <div className={styles.questionActions}>
        {isAuthenticated && (
          <BookmarkButton
            targetType="question"
            targetId={question.questionId}
            bookmarks={bookmarks}
          />
        )}
        <button
          type="button"
          className={styles.shareButton}
          onClick={handleShare}
        >
          <Share2 size={14} /> Share
        </button>

        {isAuthenticated && (
          <ReportButton
            targetType="question"
            targetId={question.questionId}
            reports={reports}
          />
        )}

        <a className={styles.answerCountLink} href="#community-answers">
          <MessageSquare size={14} />
          {answerCount} {answerCount === 1 ? "Answer" : "Answers"}
        </a>

        <ReactionBar
          kind="question"
          target={question}
          disabled={!isAuthenticated}
          onReact={onReact}
        />
      </div>
      {!isAuthenticated && (
        <p className={styles.infoMessage}>
          Sign in to react, report, or answer this question.{" "}
          <Link to="/auth" state={{ from: location }}>
            Sign in
          </Link>
        </p>
      )}
    </section>
  );
}
