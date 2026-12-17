import { useEffect, useState } from "react";

import { savedService } from "../../services/saved/saved.service.js";

// Loads and toggles the saved (bookmarked) state of the question and answers.
export function useBookmarks({ isAuthenticated, questionId, answers, setError }) {
  const [savedContent, setSavedContent] = useState({});
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    if (!isAuthenticated || !questionId) return;
    const items = [
      { targetType: "question", targetId: questionId },
      ...answers.map((answer) => ({
        targetType: "answer",
        targetId: answer.answerId,
      })),
    ];
    let active = true;
    const batches = [];
    for (let index = 0; index < items.length; index += 100) {
      batches.push(items.slice(index, index + 100));
    }
    Promise.all(batches.map((batch) => savedService.getBookmarkStatus(batch)))
      .then((results) => {
        if (!active) return;
        setSavedContent(
          Object.fromEntries(
            results
              .flat()
              .map((item) => [
                `${item.targetType}:${item.targetId}`,
                item.saved,
              ]),
          ),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [answers, isAuthenticated, questionId]);

  const isSaved = (targetType, targetId) =>
    Boolean(savedContent[`${targetType}:${targetId}`]);

  const isBusy = (targetType, targetId) =>
    busyKey === `${targetType}:${targetId}`;

  const toggle = async (targetType, targetId) => {
    if (!isAuthenticated || !targetId) return;
    const key = `${targetType}:${targetId}`;
    const nextSaved = !savedContent[key];
    setBusyKey(key);
    setError("");
    try {
      await savedService.setBookmark(targetType, targetId, nextSaved);
      setSavedContent((previous) => ({ ...previous, [key]: nextSaved }));
    } catch (err) {
      setError(err.message || "Unable to update saved content.");
    } finally {
      setBusyKey("");
    }
  };

  return { isSaved, isBusy, toggle };
}
