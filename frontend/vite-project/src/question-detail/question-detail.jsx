import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

import { answerService } from "../services/answer/answer.service.js";
import { useAuth } from "../contexts/use-auth.js";
import { useLanguage } from "../contexts/LanguageContext.jsx";

import { useQuestionData } from "./hooks/useQuestionData.js";
import { useFollowDevelopers } from "./hooks/useFollowDevelopers.js";
import { useBookmarks } from "./hooks/useBookmarks.js";
import { useAnswerComments } from "./hooks/useAnswerComments.js";
import { useRelatedQuestions } from "./hooks/useRelatedQuestions.js";
import { useContentTranslation } from "./hooks/useContentTranslation.js";
import { useReactions } from "./hooks/useReactions.js";
import { useReport } from "./hooks/useReport.js";
import { useQuestionOwnerActions } from "./hooks/useQuestionOwnerActions.js";

import QuestionCard from "./components/QuestionCard.jsx";
import AnswersSection from "./components/AnswersSection.jsx";
import AnswerFormSection from "./components/AnswerFormSection.jsx";
import RelatedQuestions from "./components/RelatedQuestions.jsx";

import styles from "./question-detail.module.css";

function QuestionDetail() {
  const { questionHash } = useParams();
  const location = useLocation();
  const { user, isAuthenticated } = useAuth();
  const { language } = useLanguage();
  const currentUserId = user?.id;

  // One error/success message shared by the whole page.
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const {
    question,
    setQuestion,
    answers,
    setAnswers,
    answerMeta,
    isLoading,
    fetchQuestion,
    loadMoreAnswers,
  } = useQuestionData({ questionHash, isAuthenticated, setError });

  const follow = useFollowDevelopers({
    isAuthenticated,
    currentUserId,
    setError,
  });
  const bookmarks = useBookmarks({
    isAuthenticated,
    questionId: question?.questionId,
    answers,
    setError,
  });
  const comments = useAnswerComments({ answers, setError, setSuccess });
  const { relatedQuestions, isLoadingRelated } = useRelatedQuestions({
    question,
    questionHash,
    isAuthenticated,
  });
  const { translatedQuestion, translatedAnswers } = useContentTranslation({
    question,
    answers,
    isAuthenticated,
    language,
    setError,
  });
  const { reactToQuestion, reactToAnswer } = useReactions({
    question,
    setQuestion,
    answers,
    setAnswers,
    setError,
  });
  const reports = useReport({ setError, setSuccess });
  const owner = useQuestionOwnerActions({
    question,
    setQuestion,
    questionHash,
    setError,
    setSuccess,
  });

  // Kept here (not in the form) so the draft survives data reloads.
  const [answerText, setAnswerText] = useState("");

  // Check whether the logged-in user owns this question
  const isOwnQuestion =
    currentUserId != null && String(question?.userId) === String(currentUserId);

  // Links to "#manage" jump straight to the owner's edit/close/delete buttons.
  useEffect(() => {
    if (isLoading || location.hash !== "#manage" || !isOwnQuestion) return;
    document
      .getElementById("question-owner-actions")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [isLoading, isOwnQuestion, location.hash]);

  const handleAnswerPosted = async (newAnswer) => {
    if (newAnswer?.answerId) {
      setAnswers((prev) => [...prev, newAnswer]);
    } else {
      // The API response did not include the answer, so reload the page data.
      await fetchQuestion();
    }
  };

  const handleAcceptedAnswer = async (answer) => {
    if (!isOwnQuestion) return;

    try {
      setError("");
      const nextAccepted = !answer.isAccepted;

      if (nextAccepted) {
        await answerService.acceptAnswer(answer.answerId, question.questionId);
      } else {
        await answerService.unacceptAnswer(
          answer.answerId,
          question.questionId,
        );
      }

      // Only one answer can be accepted: accepting one clears the others.
      setAnswers((previous) =>
        previous.map((item) => ({
          ...item,
          isAccepted: nextAccepted
            ? item.answerId === answer.answerId
            : item.answerId === answer.answerId
              ? false
              : item.isAccepted,
        })),
      );
      setSuccess(
        nextAccepted
          ? "Answer marked as accepted."
          : "Accepted answer removed.",
      );
    } catch (err) {
      setError(err.message || "Unable to update the accepted answer.");
    }
  };

  if (isLoading) {
    return (
      <div className={styles.centerMessage}>
        <div className={styles.spinner}></div>
        <p>Loading question...</p>
      </div>
    );
  }

  if (error && !question) {
    return (
      <div className={styles.centerMessage}>
        <p className={styles.error}>{error}</p>
        <button onClick={fetchQuestion} className={styles.retryButton}>
          Try Again
        </button>
      </div>
    );
  }

  const homePath = user ? "/dashboard" : "/";
  const homeLabel = user ? "Back to Dashboard" : "Back to Home";

  if (!question) {
    return (
      <div className={styles.centerMessage}>
        <p>Question not found.</p>
        <Link to={homePath}>{homeLabel}</Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <Link to={homePath} className={styles.backLink}>
          ← {homeLabel}
        </Link>

        <QuestionCard
          question={question}
          questionHash={questionHash}
          owner={owner}
          translatedQuestion={translatedQuestion}
          isAuthenticated={isAuthenticated}
          isOwnQuestion={isOwnQuestion}
          answerCount={answerMeta?.total ?? answers.length}
          follow={follow}
          bookmarks={bookmarks}
          reports={reports}
          onReact={reactToQuestion}
          onRestored={fetchQuestion}
          error={error}
          success={success}
          setError={setError}
          setSuccess={setSuccess}
        />

        <AnswersSection
          answers={answers}
          hasMoreAnswers={Boolean(answerMeta?.hasNextPage)}
          onLoadMore={loadMoreAnswers}
          translatedAnswers={translatedAnswers}
          currentUserId={currentUserId}
          isAuthenticated={isAuthenticated}
          isOwnQuestion={isOwnQuestion}
          follow={follow}
          bookmarks={bookmarks}
          reports={reports}
          comments={comments}
          onAccept={handleAcceptedAnswer}
          onReact={reactToAnswer}
          onRestored={fetchQuestion}
        />

        <AnswerFormSection
          question={question}
          questionHash={questionHash}
          isAuthenticated={isAuthenticated}
          isOwnQuestion={isOwnQuestion}
          error={error}
          success={success}
          setError={setError}
          setSuccess={setSuccess}
          answerText={answerText}
          setAnswerText={setAnswerText}
          onAnswerPosted={handleAnswerPosted}
        />

        {isAuthenticated && (
          <RelatedQuestions
            relatedQuestions={relatedQuestions}
            isLoading={isLoadingRelated}
          />
        )}
      </div>
    </div>
  );
}

export default QuestionDetail;
