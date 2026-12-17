import AnswerCard from "./AnswerCard.jsx";
import styles from "../question-detail.module.css";

// The list of community answers, with an empty state and "load more".
export default function AnswersSection({
  answers,
  hasMoreAnswers,
  onLoadMore,
  translatedAnswers,
  currentUserId,
  ...cardProps
}) {
  return (
    <section id="community-answers" className={styles.answersSection}>
      <h2>
        {answers.length} {answers.length === 1 ? "Answer" : "Answers"}
      </h2>

      {answers.length === 0 ? (
        <div className={styles.emptyAnswers}>
          <div className={styles.emptyAnswersIcon} aria-hidden="true">
            💬
          </div>
          <strong>Be the first to help!</strong>
          <p>
            This question is waiting for an expert like you. Share your
            knowledge and earn reputation points.
          </p>
        </div>
      ) : (
        <div className={styles.answerList}>
          {answers.map((answer) => (
            <AnswerCard
              key={answer.answerId}
              answer={answer}
              translatedContent={translatedAnswers[answer.answerId]}
              isOwnAnswer={
                currentUserId != null &&
                String(answer.userId) === String(currentUserId)
              }
              {...cardProps}
            />
          ))}
        </div>
      )}

      {hasMoreAnswers && (
        <button
          type="button"
          className={styles.loadMoreButton}
          onClick={onLoadMore}
        >
          Load more answers
        </button>
      )}
    </section>
  );
}
