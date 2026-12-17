import { Link } from "react-router-dom";

import styles from "../question-detail.module.css";

// Sidebar list of similar questions.
export default function RelatedQuestions({ relatedQuestions, isLoading }) {
  return (
    <aside className={styles.relatedAside}>
      <h2>Related Questions</h2>

      {isLoading ? (
        <p className={styles.relatedLoading}>Finding related topics…</p>
      ) : relatedQuestions.length === 0 ? (
        <p className={styles.relatedEmpty}>No related questions found.</p>
      ) : (
        <div className={styles.relatedList}>
          {relatedQuestions.map((related) => (
            <Link
              key={related.questionHash || related.questionId}
              to={`/questions/${related.questionHash}`}
              className={styles.relatedLink}
            >
              <span className={styles.relatedTitle}>{related.title}</span>
              {related.content && (
                <span className={styles.relatedExcerpt}>{related.content}</span>
              )}
            </Link>
          ))}
        </div>
      )}
    </aside>
  );
}
