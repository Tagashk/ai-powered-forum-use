import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { questionService } from "../services/question/question.service.js";
import styles from "./my-questions.module.css";

const MyQuestions = () => {
  const [myQuestions, setMyQuestions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchMyQuestions = useCallback(async () => {
    try {
      setIsLoading(true);
      setError("");

      const questions = [];
      let page = 1;
      let hasNextPage = true;

      while (hasNextPage) {
        const result = await questionService.getQuestionsPage({
          mine: true,
          page,
          limit: 100,
        });
        questions.push(...result.questions);
        hasNextPage = result.meta.hasNextPage;
        page += 1;
      }

      if (!Array.isArray(questions)) {
        throw new Error("Invalid questions response");
      }

      setMyQuestions(questions);
    } catch (err) {
      console.error("Failed to fetch my questions:", err);

      setError(
        err.message ||
          err.response?.data?.msg ||
          err.response?.data?.message ||
          "Unable to load your questions. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(fetchMyQuestions);
  }, [fetchMyQuestions]);

  // Loading state
  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.status}>
          <div className={styles.spinner}></div>
          <p>Loading your questions...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className={styles.container}>
        <div className={styles.status}>
          <h2>Something went wrong</h2>
          <p>{error}</p>

          <button className={styles.retryButton} onClick={fetchMyQuestions}>
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <main className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1>My Questions</h1>
          <p>Manage and view all the questions you've asked.</p>
        </div>

        <Link to="/questions/ask" className={styles.askButton}>
          + Ask a Question
        </Link>
      </div>

      <div className={styles.summary}>
        <h3>
          {myQuestions.length}{" "}
          {myQuestions.length === 1 ? "Question" : "Questions"}
        </h3>
      </div>

      {myQuestions.length === 0 ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>?</div>

          <h2>You haven't asked any questions yet</h2>

          <p>
            Start learning and sharing knowledge with the community by asking
            your first question.
          </p>

          <Link to="/questions/ask" className={styles.askButton}>
            Ask Your First Question
          </Link>
        </div>
      ) : (
        <div className={styles.questionsList}>
          {myQuestions.map((question) => (
            <article
              key={question.questionId || question.id}
              className={styles.questionCard}
            >
              <h2 className={styles.questionTitle}>{question.title}</h2>
              <p>{question.content}</p>
              <div className={styles.questionCardMeta}>
                <span>{question.isClosed ? "Closed" : "Open"}</span>
                {question.tags.map((tag) => (
                  <span className={styles.questionTag} key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
              <div className={styles.questionActions}>
                <Link
                  to={`/questions/${question.questionHash}#manage`}
                  className={`${styles.questionAction} ${styles.manageAction}`}
                >
                  Manage
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
};

export default MyQuestions;
