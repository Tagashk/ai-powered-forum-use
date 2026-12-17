import { useCallback, useEffect, useState } from "react";

import { questionService } from "../../services/question/question.service.js";
import { answerService } from "../../services/answer/answer.service.js";
import { normalizeAnswer } from "../answerUtils.js";

// Loads the question and its answers, and pages in more answers on demand.
export function useQuestionData({ questionHash, isAuthenticated, setError }) {
  const [question, setQuestion] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [answerPage, setAnswerPage] = useState(1);
  const [answerMeta, setAnswerMeta] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchQuestion = useCallback(async () => {
    try {
      setIsLoading(true);
      setError("");

      const response = isAuthenticated
        ? await questionService.getSingleQuestion(questionHash)
        : await questionService.getPublicSingleQuestion(questionHash);

      // Supports either { question, answers } or a direct question object.
      const questionData = response?.question ?? response;

      setQuestion(questionData);
      setAnswerPage(1);

      if (!isAuthenticated) {
        const answerData = response?.answers ?? [];
        setAnswers(answerData.map(normalizeAnswer));
        setAnswerMeta({
          total: response?.answersMeta?.total ?? answerData.length,
          hasNextPage: false,
        });
      } else if (questionData?.questionId) {
        const pagedAnswers = await answerService.getAnswersPage(
          questionData.questionId,
          { sortBy: "newest", page: 1, limit: 20 },
        );
        setAnswers(pagedAnswers.answers.map(normalizeAnswer));
        setAnswerMeta(pagedAnswers.meta);
      } else {
        const answerData = response?.answers ?? questionData?.answers ?? [];
        setAnswers(
          Array.isArray(answerData) ? answerData.map(normalizeAnswer) : [],
        );
        setAnswerMeta(null);
      }
    } catch (err) {
      setError(err.message || "Unable to load this question.");
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, questionHash, setError]);

  useEffect(() => {
    queueMicrotask(fetchQuestion);
  }, [fetchQuestion]);

  // Load more answers when answerPage changes
  useEffect(() => {
    if (!question?.questionId || answerPage === 1) return;

    let cancelled = false;

    answerService
      .getAnswersPage(question.questionId, {
        sortBy: "newest",
        page: answerPage,
        limit: 20,
      })
      .then((pagedAnswers) => {
        if (cancelled) return;
        setAnswers((previous) =>
          [...previous, ...pagedAnswers.answers.map(normalizeAnswer)].filter(
            (answer, index, all) =>
              all.findIndex((item) => item.answerId === answer.answerId) ===
              index,
          ),
        );
        setAnswerMeta(pagedAnswers.meta);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Unable to load more answers.");
      });

    return () => {
      cancelled = true;
    };
  }, [answerPage, question, setError]);

  const loadMoreAnswers = useCallback(
    () => setAnswerPage((current) => current + 1),
    [],
  );

  return {
    question,
    setQuestion,
    answers,
    setAnswers,
    answerMeta,
    isLoading,
    fetchQuestion,
    loadMoreAnswers,
  };
}
