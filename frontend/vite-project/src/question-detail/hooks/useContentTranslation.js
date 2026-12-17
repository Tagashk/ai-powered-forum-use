import { useEffect, useState } from "react";

import { translateTexts } from "../../services/translation/translation.service.js";

// Translates the question and answers into the selected language.
export function useContentTranslation({
  question,
  answers,
  isAuthenticated,
  language,
  setError,
}) {
  const [translatedQuestion, setTranslatedQuestion] = useState(null);
  const [translatedAnswers, setTranslatedAnswers] = useState({});

  useEffect(() => {
    let cancelled = false;

    const translateQuestionContent = async () => {
      if (!question || !isAuthenticated) {
        setTranslatedQuestion(null);
        setTranslatedAnswers({});
        return;
      }

      if (language === "en") {
        setTranslatedQuestion(null);
        setTranslatedAnswers({});
        return;
      }

      try {
        setError("");
        const [title, content, ...answerContents] = await translateTexts(
          [
            question.title,
            question.content,
            ...answers.map((answer) => answer.content),
          ],
          language,
        );

        if (!cancelled) {
          setTranslatedQuestion(title && content ? { title, content } : null);
          setTranslatedAnswers(
            Object.fromEntries(
              answerContents.map((text, index) => [
                answers[index]?.answerId,
                text,
              ]),
            ),
          );
        }
      } catch (translationError) {
        if (!cancelled) {
          setTranslatedQuestion(null);
          setTranslatedAnswers({});
          setError(
            translationError?.message || "Unable to translate this page.",
          );
        }
      }
    };

    queueMicrotask(translateQuestionContent);

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, language, question, answers, setError]);

  return { translatedQuestion, translatedAnswers };
}
