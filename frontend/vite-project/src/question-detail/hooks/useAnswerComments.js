import { useEffect, useState } from "react";

import { answerService } from "../../services/answer/answer.service.js";

// Loads comments for every answer and posts new ones.
export function useAnswerComments({ answers, setError, setSuccess }) {
  const [commentsByAnswer, setCommentsByAnswer] = useState({});
  const [drafts, setDrafts] = useState({});

  useEffect(() => {
    if (!answers.length) return;

    let cancelled = false;

    Promise.all(
      answers.map(async (answer) => {
        const comments = await answerService.listAnswerComments(
          answer.answerId,
        );
        return [answer.answerId, comments];
      }),
    )
      .then((entries) => {
        if (!cancelled) setCommentsByAnswer(Object.fromEntries(entries));
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [answers]);

  const commentsFor = (answerId) => commentsByAnswer[answerId] || [];

  const draftFor = (answerId) => drafts[answerId] || "";

  const setDraft = (answerId, value) =>
    setDrafts((previous) => ({ ...previous, [answerId]: value }));

  const post = async (answerId) => {
    const content = String(drafts[answerId] || "").trim();
    if (content.length < 2) {
      setError("Comment must contain at least 2 characters.");
      return;
    }

    try {
      setError("");
      const comment = await answerService.createAnswerComment(
        answerId,
        content,
      );
      setCommentsByAnswer((previous) => ({
        ...previous,
        [answerId]: [...(previous[answerId] || []), comment],
      }));
      setDrafts((previous) => ({ ...previous, [answerId]: "" }));
      setSuccess("Comment posted successfully.");
    } catch (err) {
      setError(err.message || "Unable to post comment.");
    }
  };

  return { commentsFor, draftFor, setDraft, post };
}
