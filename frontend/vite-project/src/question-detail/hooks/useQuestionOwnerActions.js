import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { questionService } from "../../services/question/question.service.js";

// Edit, close/reopen and delete actions for the question's author.
export function useQuestionOwnerActions({
  question,
  setQuestion,
  questionHash,
  setError,
  setSuccess,
}) {
  const navigate = useNavigate();
  const [isEditing, setIsEditing] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [draft, setDraft] = useState({ title: "", content: "", tags: "" });

  const updateDraft = (field, value) =>
    setDraft((previous) => ({ ...previous, [field]: value }));

  const startEdit = () => {
    setDraft({
      title: question.title || "",
      content: question.content || "",
      tags: Array.isArray(question.tags) ? question.tags.join(", ") : "",
    });
    setError("");
    setIsEditing(true);
  };

  const cancelEdit = () => setIsEditing(false);

  const save = async (event) => {
    event.preventDefault();
    const tags = draft.tags
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean);

    try {
      setIsUpdating(true);
      setError("");
      const result = await questionService.updateQuestion(questionHash, {
        title: draft.title,
        content: draft.content,
        tags,
      });
      setQuestion(result.question);
      setIsEditing(false);
      setSuccess(
        result.embeddingStatus === "failed"
          ? "Question updated. Similar-question indexing will need to be retried."
          : "Question updated successfully.",
      );
    } catch (err) {
      setError(err.message || "Unable to update this question.");
    } finally {
      setIsUpdating(false);
    }
  };

  const toggleClosed = async () => {
    try {
      setIsUpdating(true);
      setError("");
      const result = await questionService.updateQuestion(questionHash, {
        isClosed: !question.isClosed,
      });
      setQuestion(result.question);
      setSuccess(
        result.question.isClosed
          ? "Question closed. New answers are disabled."
          : "Question reopened.",
      );
    } catch (err) {
      setError(err.message || "Unable to update question status.");
    } finally {
      setIsUpdating(false);
    }
  };

  const remove = async () => {
    if (
      !window.confirm(
        "Delete this question? It will be removed from the forum.",
      )
    ) {
      return;
    }

    try {
      setIsUpdating(true);
      setError("");
      await questionService.deleteQuestion(questionHash);
      navigate("/my-questions", { replace: true });
    } catch (err) {
      setError(err.message || "Unable to delete this question.");
    } finally {
      setIsUpdating(false);
    }
  };

  return {
    isEditing,
    isUpdating,
    draft,
    updateDraft,
    startEdit,
    cancelEdit,
    save,
    toggleClosed,
    remove,
  };
}
