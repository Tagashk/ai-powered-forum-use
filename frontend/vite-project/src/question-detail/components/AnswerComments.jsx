import styles from "../question-detail.module.css";

// Comment thread under one answer, plus the input for adding a comment.
export default function AnswerComments({ answerId, comments, isAuthenticated }) {
  return (
    <div className={styles.answerComments}>
      {comments.commentsFor(answerId).map((comment) => (
        <div key={comment.comment_id} className={styles.answerComment}>
          <strong>
            {[comment.first_name, comment.last_name]
              .filter(Boolean)
              .join(" ") || "Community member"}
          </strong>
          <span>{comment.content}</span>
        </div>
      ))}

      {isAuthenticated && (
        <div className={styles.commentForm}>
          <input
            type="text"
            value={comments.draftFor(answerId)}
            onChange={(event) => comments.setDraft(answerId, event.target.value)}
            placeholder="Comment on this answer..."
            maxLength={1000}
          />
          <button type="button" onClick={() => comments.post(answerId)}>
            Comment
          </button>
        </div>
      )}
    </div>
  );
}
