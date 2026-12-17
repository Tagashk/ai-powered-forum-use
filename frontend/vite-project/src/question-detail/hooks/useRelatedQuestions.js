import { useCallback, useEffect, useState } from "react";

import { questionService } from "../../services/question/question.service.js";

// Fetches questions similar to the current one (signed-in users only).
export function useRelatedQuestions({ question, questionHash, isAuthenticated }) {
  const [relatedQuestions, setRelatedQuestions] = useState([]);
  const [isLoadingRelated, setIsLoadingRelated] = useState(false);

  const fetchRelatedQuestions = useCallback(async () => {
    if (!question || !isAuthenticated) return;

    setIsLoadingRelated(true);

    try {
      const related = await questionService.getSimilarQuestions(questionHash, {
        k: 5,
        threshold: 0.75,
      });
      setRelatedQuestions(related);
    } catch {
      setRelatedQuestions([]);
    } finally {
      setIsLoadingRelated(false);
    }
  }, [isAuthenticated, question, questionHash]);

  useEffect(() => {
    if (question) {
      const timeoutId = setTimeout(() => {
        fetchRelatedQuestions();
      }, 0);

      return () => clearTimeout(timeoutId);
    }

    return undefined;
  }, [question, fetchRelatedQuestions]);

  return { relatedQuestions, isLoadingRelated };
}
