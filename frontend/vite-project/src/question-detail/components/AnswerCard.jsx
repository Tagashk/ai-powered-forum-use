import ReactMarkdown from "react-markdown";
import { CheckCircle2 } from "lucide-react";

import RevisionHistory from "../RevisionHistory.jsx";
import AnswerComments from "./AnswerComments.jsx";
import {
  AuthorName,
  BookmarkButton,
  FollowButton,
  ReactionBar,
  ReportButton,
} from "./common.jsx";
import styles from "../question-detail.module.css";

// One answer: content, author, actions, comments and reactions.
export default function AnswerCard({
  answer,
  translatedContent,
  isAuthenticated,
  isOwnAnswer,
  isOwnQuestion,
  follow,
  bookmarks,
  reports,
  comments,
  onAccept,
  onReact,
  onRestored,
}) {
  return (
    <article
      className={`${styles.answerCard}${answer.isAccepted ? ` ${styles.acceptedAnswerCard}` : ""}`}
    >
      {answer.isAccepted && (
        <div className={styles.acceptedBadge}>
          <CheckCircle2 size={15} /> Accepted answer
        </div>
      )}

      <div className={styles.answerContent}>
        <ReactMarkdown>{translatedContent || answer.content || ""}</ReactMarkdown>
      </div>

      {isOwnAnswer && (
        <RevisionHistory
          type="answer"
          targetId={answer.answerId}
          onRestored={onRestored}
        />
      )}

      <div className={styles.answerAuthor}>
        <strong>
          <AuthorName userId={answer.userId} name={answer.authorName} />
        </strong>

        <FollowButton userId={answer.userId} follow={follow} />

        <span>
          {answer.createdAt
            ? new Date(answer.createdAt).toLocaleDateString()
            : ""}
        </span>
        {isAuthenticated && (
          <BookmarkButton
            targetType="answer"
            targetId={answer.answerId}
            bookmarks={bookmarks}
          />
        )}
        {isAuthenticated && (
          <ReportButton
            targetType="answer"
            targetId={answer.answerId}
            reports={reports}
          />
        )}
      </div>

      <AnswerComments
        answerId={answer.answerId}
        comments={comments}
        isAuthenticated={isAuthenticated}
      />

      <div className={styles.answerActions}>
        {isOwnQuestion && (
          <button
            type="button"
            className={styles.acceptButton}
            onClick={() => onAccept(answer)}
            aria-pressed={answer.isAccepted}
          >
            {answer.isAccepted ? "✅ Accepted" : "🤔 Accept Answer"}
          </button>
        )}
      </div>

      <ReactionBar
        kind="answer"
        target={answer}
        disabled={!isAuthenticated}
        onReact={(reaction) => onReact(answer.answerId, reaction)}
      />
    </article>
  );
}
