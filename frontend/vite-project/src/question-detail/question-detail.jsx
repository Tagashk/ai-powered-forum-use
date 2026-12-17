import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import {
  AlertTriangle,
  Bookmark,
  Bold,
  CheckCircle2,
  Code2,
  Italic,
  Link2,
  MessageSquare,
  Share2,
  Heart,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";

import { questionService } from "../services/question/question.service.js";
import { answerService } from "../services/answer/answer.service.js";
import { reportService } from "../services/report/report.service.js";
import { useAuth } from "../contexts/use-auth.js";
import { useLanguage } from "../contexts/LanguageContext.jsx";
import { translateTexts } from "../services/translation/translation.service.js";
import { savedService } from "../services/saved/saved.service.js";
import { followService } from "../services/follow/follow.service.js";
import RevisionHistory from "./RevisionHistory.jsx";

import styles from "./question-detail.module.css";

// Minimum answer length
const MIN_ANSWER_LENGTH = 20;

function normalizeAnswer(answer = {}) {
  const firstName = answer.firstName ?? answer.first_name ?? "";
  const lastName = answer.lastName ?? answer.last_name ?? "";
  const authorName =
    answer.authorName ||
    [firstName, lastName].filter(Boolean).join(" ") ||
    "Community member";

  return {
    ...answer,
    answerId: answer.answerId ?? answer.answer_id,
    userId: answer.userId ?? answer.user_id,
    content: answer.content || "",
    createdAt: answer.createdAt ?? answer.created_at,
    isAccepted: Boolean(answer.isAccepted ?? answer.is_accepted),
    voteScore: Number(answer.voteScore ?? answer.vote_score ?? 0),
    userVote: Number(answer.userVote ?? answer.user_vote ?? 0),
    userReaction: answer.userReaction ?? answer.user_reaction ?? null,
    loveCount: Number(answer.loveCount ?? answer.love_count ?? 0),
    likeCount: Number(answer.likeCount ?? answer.like_count ?? 0),
    dislikeCount: Number(answer.dislikeCount ?? answer.dislike_count ?? 0),
    authorName,
  };
}

function getFitStyleKey(level = "") {
  const normalized = String(level).trim().toLowerCase();

  if (normalized === "good") return "good";
  if (normalized === "partially good" || normalized === "fair")
    return "partiallygood";
  if (normalized === "weak" || normalized === "needs work") return "weak";
  return "";
}

function QuestionDetail() {
  const { questionHash } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { language } = useLanguage();

  const [question, setQuestion] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [savedContent, setSavedContent] = useState({});
  const [bookmarkBusy, setBookmarkBusy] = useState("");
  const [followedDevelopers, setFollowedDevelopers] = useState([]);
  const [followBusy, setFollowBusy] = useState(false);
  const [answerPage, setAnswerPage] = useState(1);
  const [answerMeta, setAnswerMeta] = useState(null);
  const [relatedQuestions, setRelatedQuestions] = useState([]);
  const [commentsByAnswer, setCommentsByAnswer] = useState({});
  const [commentDrafts, setCommentDrafts] = useState({});

  const [isLoadingRelated, setIsLoadingRelated] = useState(false);

  const [answerText, setAnswerText] = useState("");
  const answerTextRef = useRef(null);
  const answerSelectionRef = useRef({ start: 0, end: 0 });

  const [isLoading, setIsLoading] = useState(true);
  const [isPosting, setIsPosting] = useState(false);
  const [isCheckingFit, setIsCheckingFit] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [isEditingQuestion, setIsEditingQuestion] = useState(false);
  const [isUpdatingQuestion, setIsUpdatingQuestion] = useState(false);
  const [questionEditDraft, setQuestionEditDraft] = useState({
    title: "",
    content: "",
    tags: "",
  });

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [fitFeedback, setFitFeedback] = useState(null);

  const [translatedQuestion, setTranslatedQuestion] = useState(null);
  const [translatedAnswers, setTranslatedAnswers] = useState({});

  const currentUserId = user?.id;

  // Fetch question and answers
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
  }, [isAuthenticated, questionHash]);

  useEffect(() => {
    queueMicrotask(fetchQuestion);
  }, [fetchQuestion]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    followService
      .getSettings()
      .then((result) => {
        if (active)
          setFollowedDevelopers(
            result.developers.map((developer) => Number(developer.id)),
          );
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !question?.questionId) return;
    const items = [
      { targetType: "question", targetId: question.questionId },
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
  }, [answers, isAuthenticated, question?.questionId]);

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

  // Related questions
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

  // Check whether the logged-in user owns this question
  const isOwnQuestion =
    currentUserId != null && String(question?.userId) === String(currentUserId);

  useEffect(() => {
    if (isLoading || location.hash !== "#manage" || !isOwnQuestion) return;
    document
      .getElementById("question-owner-actions")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [isLoading, isOwnQuestion, location.hash]);

  const startQuestionEdit = () => {
    setQuestionEditDraft({
      title: question.title || "",
      content: question.content || "",
      tags: Array.isArray(question.tags) ? question.tags.join(", ") : "",
    });
    setError("");
    setIsEditingQuestion(true);
  };

  const handleSaveQuestion = async (event) => {
    event.preventDefault();
    const tags = questionEditDraft.tags
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean);

    try {
      setIsUpdatingQuestion(true);
      setError("");
      const result = await questionService.updateQuestion(questionHash, {
        title: questionEditDraft.title,
        content: questionEditDraft.content,
        tags,
      });
      setQuestion(result.question);
      setIsEditingQuestion(false);
      setSuccess(
        result.embeddingStatus === "failed"
          ? "Question updated. Similar-question indexing will need to be retried."
          : "Question updated successfully.",
      );
    } catch (err) {
      setError(err.message || "Unable to update this question.");
    } finally {
      setIsUpdatingQuestion(false);
    }
  };

  const handleToggleQuestionClosed = async () => {
    try {
      setIsUpdatingQuestion(true);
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
      setIsUpdatingQuestion(false);
    }
  };

  const handleDeleteQuestion = async () => {
    if (
      !window.confirm(
        "Delete this question? It will be removed from the forum.",
      )
    ) {
      return;
    }

    try {
      setIsUpdatingQuestion(true);
      setError("");
      await questionService.deleteQuestion(questionHash);
      navigate("/my-questions", { replace: true });
    } catch (err) {
      setError(err.message || "Unable to delete this question.");
    } finally {
      setIsUpdatingQuestion(false);
    }
  };

  // Handle answer input
  const handleAnswerChange = (e) => {
    setAnswerText(e.target.value);
    setError("");
    setSuccess("");
    setFitFeedback(null);
  };

  // Validate answer
  const validateAnswer = () => {
    if (answerText.trim().length < MIN_ANSWER_LENGTH) {
      setError(
        `Your answer must be at least ${MIN_ANSWER_LENGTH} characters long.`,
      );
      return false;
    }

    return true;
  };

  // Post answer
  const handlePostAnswer = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!validateAnswer()) return;

    if (isOwnQuestion) {
      setError(
        "This is your topic. You can refine the question or wait for someone in the community to respond.",
      );
      return;
    }

    if (question.isClosed) {
      setError("This question is closed and no longer accepts answers.");
      return;
    }

    try {
      setIsPosting(true);

      const response = await answerService.postAnswer(
        question.questionId,
        answerText.trim(),
      );

      // Add the newly created answer to the list.
      const newAnswer = normalizeAnswer(response?.answer ?? response);

      if (newAnswer && newAnswer.answerId) {
        setAnswers((prev) => [...prev, newAnswer]);
      } else {
        // If the API response does not contain the answer object,
        // fetch the updated question and answers.
        await fetchQuestion();
      }

      setAnswerText("");
      setFitFeedback(null);
      setSuccess("Your answer was posted successfully.");
    } catch (err) {
      setError(err.message || "Unable to post your answer.");
    } finally {
      setIsPosting(false);
    }
  };

  // AI Answer Fit
  const handleCheckAnswerFit = async () => {
    setError("");
    setSuccess("");
    setFitFeedback(null);

    if (!validateAnswer()) return;

    if (isOwnQuestion) {
      setFitFeedback({
        level: "Weak",
        note: "This is your topic, so the answer fit check is not available. You can improve the question or let the community answer it.",
      });
      return;
    }

    try {
      setIsCheckingFit(true);

      const response = await answerService.assessAnswerFit(
        questionHash,
        answerText.trim(),
        `${question?.title || ""} ${question?.content || ""}`.trim(),
      );

      setFitFeedback(response?.data ?? response);
    } catch (err) {
      setError(err.message || "Unable to assess your answer.");
    } finally {
      setIsCheckingFit(false);
    }
  };

  const applyAnswerFormatting = (before, after = before) => {
    const textarea = answerTextRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? start;
    const selectedText = answerText.slice(start, end);

    const replacement = selectedText
      ? `${before}${selectedText}${after}`
      : `${before}text${after}`;

    const nextText =
      answerText.slice(0, start) + replacement + answerText.slice(end);

    setAnswerText(nextText);

    requestAnimationFrame(() => {
      textarea.focus();

      if (selectedText) {
        textarea.setSelectionRange(start + before.length, end + before.length);
      } else {
        const textStart = start + before.length;
        textarea.setSelectionRange(textStart, textStart + 4);
      }

      answerSelectionRef.current = {
        start: textarea.selectionStart,
        end: textarea.selectionEnd,
      };
    });
  };

  const applyAnswerLink = () => {
    const textarea = answerTextRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? start;
    const selectedText = answerText.slice(start, end);
    const label = selectedText || "link text";
    const replacement = `[${label}](https://example.com)`;

    setAnswerText(
      answerText.slice(0, start) + replacement + answerText.slice(end),
    );

    requestAnimationFrame(() => {
      textarea.focus();
      const urlStart = start + label.length + 3;
      const urlEnd = urlStart + "https://example.com".length;
      textarea.setSelectionRange(urlStart, urlEnd);
      answerSelectionRef.current = {
        start: urlStart,
        end: urlEnd,
      };
    });
  };

  const handleShareQuestion = async () => {
    const shareData = {
      title: question?.title || "Forum question",
      text: question?.content || "",
      url: window.location.href,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        setSuccess("Question link copied to clipboard.");
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        setError("Unable to share this question.");
      }
    }
  };

  const handleReport = async ({ targetType, targetId }) => {
    const reason = window.prompt(
      "Report reason (spam, harassment, inappropriate, incorrect, duplicate, or other):",
      "inappropriate",
    );

    if (!reason) return;

    const normalizedReason = reason.trim().toLowerCase();
    const validReasons = [
      "spam",
      "harassment",
      "inappropriate",
      "incorrect",
      "duplicate",
      "other",
    ];

    if (!validReasons.includes(normalizedReason)) {
      setError("Choose a valid report reason.");
      return;
    }

    const description = window.prompt("Optional report description:", "") ?? "";

    try {
      setIsReporting(true);
      setError("");
      await reportService.createReport({
        targetType,
        targetId,
        reason: normalizedReason,
        description,
      });
      setSuccess("Report submitted for review.");
    } catch (err) {
      setError(err.message || "Unable to submit report.");
    } finally {
      setIsReporting(false);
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

      setAnswers((previous) =>
        previous.map((item) => ({
          ...item,
          isAccepted:
            nextAccepted && item.answerId === answer.answerId
              ? true
              : nextAccepted
                ? false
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

  const handlePostComment = async (answerId) => {
    const content = String(commentDrafts[answerId] || "").trim();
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
      setCommentDrafts((previous) => ({ ...previous, [answerId]: "" }));
      setSuccess("Comment posted successfully.");
    } catch (err) {
      setError(err.message || "Unable to post comment.");
    }
  };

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
  }, [isAuthenticated, language, question, answers]);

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
  }, [answerPage, question]);

  const toggleBookmark = async (targetType, targetId) => {
    if (!isAuthenticated || !targetId) return;
    const key = `${targetType}:${targetId}`;
    const nextSaved = !savedContent[key];
    setBookmarkBusy(key);
    setError("");
    try {
      await savedService.setBookmark(targetType, targetId, nextSaved);
      setSavedContent((previous) => ({ ...previous, [key]: nextSaved }));
    } catch (err) {
      setError(err.message || "Unable to update saved content.");
    } finally {
      setBookmarkBusy("");
    }
  };

  const toggleDeveloperFollow = async (developerId) => {
    const id = Number(developerId);
    if (
      !isAuthenticated ||
      !Number.isSafeInteger(id) ||
      id === Number(currentUserId)
    )
      return;
    const next = !followedDevelopers.includes(id);
    setFollowBusy(true);
    setError("");
    try {
      await followService.setDeveloperFollow(id, next);
      setFollowedDevelopers((previous) =>
        next ? [...previous, id] : previous.filter((item) => item !== id),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setFollowBusy(false);
    }
  };

  const handleQuestionReaction = async (reaction) => {
    if (!question?.questionId) return;
    const removing = question.userReaction === reaction;
    const vote = removing ? 0 : reaction === "dislike" ? -1 : 1;

    try {
      setError("");
      const result = await questionService.voteQuestion(
        question.questionId,
        vote,
        removing ? null : reaction,
      );
      setQuestion((previous) => ({
        ...previous,
        voteScore: Number(result?.voteScore ?? previous.voteScore ?? 0),
        userVote: reaction === "dislike" && !removing ? -1 : removing ? 0 : 1,
        userReaction: removing ? null : reaction,
        loveCount: Number(result?.loveCount ?? previous.loveCount ?? 0),
        likeCount: Number(result?.likeCount ?? previous.likeCount ?? 0),
        dislikeCount: Number(
          result?.dislikeCount ?? previous.dislikeCount ?? 0,
        ),
      }));
    } catch (err) {
      setError(err.message || "Unable to record your vote.");
    }
  };

  const handleAnswerReaction = async (answerId, reaction) => {
    const answer = answers.find((item) => item.answerId === answerId);
    if (!answer) return;

    const removing = answer.userReaction === reaction;
    const vote = removing ? 0 : reaction === "dislike" ? -1 : 1;

    try {
      setError("");
      const result = await answerService.voteAnswer(
        answerId,
        vote,
        removing ? null : reaction,
      );
      setAnswers((previous) =>
        previous.map((item) =>
          item.answerId === answerId
            ? {
                ...item,
                voteScore: Number(result?.voteScore ?? item.voteScore),
                userVote: vote,
                userReaction: removing ? null : reaction,
                loveCount: Number(result?.loveCount ?? item.loveCount ?? 0),
                likeCount: Number(result?.likeCount ?? item.likeCount ?? 0),
                dislikeCount: Number(
                  result?.dislikeCount ?? item.dislikeCount ?? 0,
                ),
              }
            : item,
        ),
      );
    } catch (err) {
      setError(err.message || "Unable to record your reaction.");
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

  if (!question) {
    return (
      <div className={styles.centerMessage}>
        <p>Question not found.</p>
        <Link to={user ? "/dashboard" : "/"}>
          {user ? "Back to Dashboard" : "Back to Home"}
        </Link>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <Link to={user ? "/dashboard" : "/"} className={styles.backLink}>
          ← {user ? "Back to Dashboard" : "Back to Home"}
        </Link>

        {/* Question */}
        <section className={styles.questionCard}>
          <div className={styles.questionHeader}>
            <span className={styles.category}>Question</span>
            {question.isClosed && (
              <span className={styles.closedBadge}>Closed</span>
            )}

            <span className={styles.date}>
              {question.createdAt
                ? new Date(question.createdAt).toLocaleDateString()
                : ""}
            </span>
          </div>

          {isEditingQuestion ? (
            <form
              className={styles.questionEditForm}
              onSubmit={handleSaveQuestion}
            >
              <label htmlFor="edit-question-title">Title</label>
              <input
                id="edit-question-title"
                value={questionEditDraft.title}
                onChange={(event) =>
                  setQuestionEditDraft((draft) => ({
                    ...draft,
                    title: event.target.value,
                  }))
                }
                maxLength={255}
                required
                minLength={5}
              />
              <label htmlFor="edit-question-content">Details</label>
              <textarea
                id="edit-question-content"
                value={questionEditDraft.content}
                onChange={(event) =>
                  setQuestionEditDraft((draft) => ({
                    ...draft,
                    content: event.target.value,
                  }))
                }
                minLength={10}
                required
                rows={8}
              />
              <label htmlFor="edit-question-tags">Topics</label>
              <input
                id="edit-question-tags"
                value={questionEditDraft.tags}
                onChange={(event) =>
                  setQuestionEditDraft((draft) => ({
                    ...draft,
                    tags: event.target.value,
                  }))
                }
                placeholder="javascript, react, node.js"
              />
              <small>Use up to 5 comma-separated tags.</small>
              <div className={styles.questionEditActions}>
                <button type="submit" disabled={isUpdatingQuestion}>
                  {isUpdatingQuestion ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  disabled={isUpdatingQuestion}
                  onClick={() => setIsEditingQuestion(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <h1>{translatedQuestion?.title || question.title}</h1>

              <div className={styles.questionContent}>
                <ReactMarkdown>
                  {translatedQuestion?.content || question.content || ""}
                </ReactMarkdown>
              </div>
            </>
          )}

          <div className={styles.author}>
            Asked by{" "}
            <strong>
              {question.userId ? (
                <Link to={`/users/${encodeURIComponent(question.userId)}`}>
                  {question.authorName || "Community member"}
                </Link>
              ) : (
                question.authorName || "Community member"
              )}
            </strong>
            {isAuthenticated &&
              question.userId &&
              Number(question.userId) !== Number(currentUserId) && (
                <button
                  type="button"
                  className={styles.shareButton}
                  disabled={followBusy}
                  aria-pressed={followedDevelopers.includes(
                    Number(question.userId),
                  )}
                  onClick={() => toggleDeveloperFollow(question.userId)}
                >
                  {followedDevelopers.includes(Number(question.userId))
                    ? "Following"
                    : "Follow developer"}
                </button>
              )}
          </div>

          {!isEditingQuestion && question.tags?.length > 0 && (
            <div className={styles.questionTags} aria-label="Question topics">
              {question.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          )}

          {isOwnQuestion && !isEditingQuestion && (
            <div
              id="question-owner-actions"
              className={styles.questionOwnerActions}
            >
              <button
                type="button"
                onClick={startQuestionEdit}
                disabled={isUpdatingQuestion}
              >
                Edit question
              </button>
              <button
                type="button"
                onClick={handleToggleQuestionClosed}
                disabled={isUpdatingQuestion}
              >
                {question.isClosed ? "Reopen question" : "Close question"}
              </button>
              <button
                type="button"
                className={styles.deleteQuestionButton}
                onClick={handleDeleteQuestion}
                disabled={isUpdatingQuestion}
              >
                Delete question
              </button>
            </div>
          )}

          {isOwnQuestion && (
            <RevisionHistory
              type="question"
              targetId={questionHash}
              onRestored={fetchQuestion}
            />
          )}

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          {success && (
            <p className={styles.success} role="status">
              {success}
            </p>
          )}

          <div className={styles.questionActions}>
            {isAuthenticated && (
              <button
                type="button"
                className={styles.shareButton}
                disabled={bookmarkBusy === `question:${question.questionId}`}
                aria-pressed={Boolean(
                  savedContent[`question:${question.questionId}`],
                )}
                onClick={() => toggleBookmark("question", question.questionId)}
              >
                <Bookmark size={14} />
                {savedContent[`question:${question.questionId}`]
                  ? "Saved"
                  : "Save"}
              </button>
            )}
            <button
              type="button"
              className={styles.shareButton}
              onClick={handleShareQuestion}
            >
              <Share2 size={14} /> Share
            </button>

            {isAuthenticated && (
              <button
                type="button"
                className={styles.shareButton}
                disabled={isReporting}
                onClick={() =>
                  handleReport({
                    targetType: "question",
                    targetId: question.questionId,
                  })
                }
              >
                <AlertTriangle size={14} /> Report
              </button>
            )}

            <a className={styles.answerCountLink} href="#community-answers">
              <MessageSquare size={14} />
              {answerMeta?.total ?? answers.length}{" "}
              {(answerMeta?.total ?? answers.length) === 1
                ? "Answer"
                : "Answers"}
            </a>

            <div className={styles.questionVoting}>
              <button
                type="button"
                disabled={!isAuthenticated}
                title={!isAuthenticated ? "Sign in to react" : undefined}
                className={`${styles.questionReactionButton}${question.userReaction === "love" ? ` ${styles.loveActive}` : ""}`}
                onClick={() => handleQuestionReaction("love")}
                aria-label="Love question"
                aria-pressed={question.userReaction === "love"}
              >
                <Heart
                  size={17}
                  fill={
                    question.userReaction === "love" ? "currentColor" : "none"
                  }
                />
                <strong>{Number(question.loveCount || 0)}</strong>
              </button>
              <button
                type="button"
                disabled={!isAuthenticated}
                title={!isAuthenticated ? "Sign in to react" : undefined}
                className={`${styles.questionReactionButton}${question.userReaction === "like" ? ` ${styles.likeActive}` : ""}`}
                onClick={() => handleQuestionReaction("like")}
                aria-label="Like question"
                aria-pressed={question.userReaction === "like"}
              >
                <ThumbsUp size={17} />
                <strong>{Number(question.likeCount || 0)}</strong>
              </button>
              <button
                type="button"
                disabled={!isAuthenticated}
                title={!isAuthenticated ? "Sign in to react" : undefined}
                className={`${styles.questionReactionButton}${question.userReaction === "dislike" ? ` ${styles.dislikeActive}` : ""}`}
                onClick={() => handleQuestionReaction("dislike")}
                aria-label="Dislike question"
                aria-pressed={question.userReaction === "dislike"}
              >
                <ThumbsDown size={17} />
                <strong>{Number(question.dislikeCount || 0)}</strong>
              </button>
            </div>
          </div>
          {!isAuthenticated && (
            <p className={styles.infoMessage}>
              Sign in to react, report, or answer this question.{" "}
              <Link to="/auth" state={{ from: location }}>
                Sign in
              </Link>
            </p>
          )}
        </section>

        {/* Answers */}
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
                <article
                  key={answer.answerId}
                  className={`${styles.answerCard}${answer.isAccepted ? ` ${styles.acceptedAnswerCard}` : ""}`}
                >
                  {answer.isAccepted && (
                    <div className={styles.acceptedBadge}>
                      <CheckCircle2 size={15} /> Accepted answer
                    </div>
                  )}

                  <div className={styles.answerContent}>
                    <ReactMarkdown>
                      {translatedAnswers[answer.answerId] ||
                        answer.content ||
                        ""}
                    </ReactMarkdown>
                  </div>

                  {currentUserId != null &&
                    String(answer.userId) === String(currentUserId) && (
                      <RevisionHistory
                        type="answer"
                        targetId={answer.answerId}
                        onRestored={fetchQuestion}
                      />
                    )}

                  <div className={styles.answerAuthor}>
                    <strong>
                      {answer.userId ? (
                        <Link
                          to={`/users/${encodeURIComponent(answer.userId)}`}
                        >
                          {answer.authorName || "Community member"}
                        </Link>
                      ) : (
                        answer.authorName || "Community member"
                      )}
                    </strong>

                    {isAuthenticated &&
                      answer.userId &&
                      Number(answer.userId) !== Number(currentUserId) && (
                        <button
                          type="button"
                          className={styles.shareButton}
                          disabled={followBusy}
                          aria-pressed={followedDevelopers.includes(
                            Number(answer.userId),
                          )}
                          onClick={() => toggleDeveloperFollow(answer.userId)}
                        >
                          {followedDevelopers.includes(Number(answer.userId))
                            ? "Following"
                            : "Follow developer"}
                        </button>
                      )}

                    <span>
                      {answer.createdAt
                        ? new Date(answer.createdAt).toLocaleDateString()
                        : ""}
                    </span>
                    {isAuthenticated && (
                      <button
                        type="button"
                        className={styles.shareButton}
                        disabled={bookmarkBusy === `answer:${answer.answerId}`}
                        aria-pressed={Boolean(
                          savedContent[`answer:${answer.answerId}`],
                        )}
                        onClick={() =>
                          toggleBookmark("answer", answer.answerId)
                        }
                      >
                        <Bookmark size={14} />
                        {savedContent[`answer:${answer.answerId}`]
                          ? "Saved"
                          : "Save"}
                      </button>
                    )}
                    {isAuthenticated && (
                      <button
                        type="button"
                        className={styles.shareButton}
                        disabled={isReporting}
                        onClick={() =>
                          handleReport({
                            targetType: "answer",
                            targetId: answer.answerId,
                          })
                        }
                      >
                        <AlertTriangle size={14} /> Report
                      </button>
                    )}
                  </div>

                  <div className={styles.answerComments}>
                    {(commentsByAnswer[answer.answerId] || []).map(
                      (comment) => (
                        <div
                          key={comment.comment_id}
                          className={styles.answerComment}
                        >
                          <strong>
                            {[comment.first_name, comment.last_name]
                              .filter(Boolean)
                              .join(" ") || "Community member"}
                          </strong>
                          <span>{comment.content}</span>
                        </div>
                      ),
                    )}

                    {isAuthenticated && (
                      <div className={styles.commentForm}>
                        <input
                          type="text"
                          value={commentDrafts[answer.answerId] || ""}
                          onChange={(event) =>
                            setCommentDrafts((previous) => ({
                              ...previous,
                              [answer.answerId]: event.target.value,
                            }))
                          }
                          placeholder="Comment on this answer..."
                          maxLength={1000}
                        />
                        <button
                          type="button"
                          onClick={() => handlePostComment(answer.answerId)}
                        >
                          Comment
                        </button>
                      </div>
                    )}
                  </div>

                  <div className={styles.answerActions}>
                    {isOwnQuestion && (
                      <button
                        type="button"
                        className={styles.acceptButton}
                        onClick={() => handleAcceptedAnswer(answer)}
                        aria-pressed={answer.isAccepted}
                      >
                        {answer.isAccepted ? "✅ Accepted" : "🤔 Accept Answer"}
                      </button>
                    )}
                  </div>

                  {/* Answer voting controls */}
                  <div className={styles.answerVotingBottom}>
                    <button
                      type="button"
                      disabled={!isAuthenticated}
                      title={!isAuthenticated ? "Sign in to react" : undefined}
                      className={`${styles.answerReactionButton}${answer.userReaction === "love" ? ` ${styles.loveActive}` : ""}`}
                      onClick={() =>
                        handleAnswerReaction(answer.answerId, "love")
                      }
                      aria-label="Love answer"
                      aria-pressed={answer.userReaction === "love"}
                    >
                      <Heart
                        size={16}
                        fill={
                          answer.userReaction === "love"
                            ? "currentColor"
                            : "none"
                        }
                      />
                      <strong>{Number(answer.loveCount || 0)}</strong>
                    </button>
                    <button
                      type="button"
                      disabled={!isAuthenticated}
                      title={!isAuthenticated ? "Sign in to react" : undefined}
                      className={`${styles.answerReactionButton}${answer.userReaction === "like" ? ` ${styles.likeActive}` : ""}`}
                      onClick={() =>
                        handleAnswerReaction(answer.answerId, "like")
                      }
                      aria-label="Like answer"
                      aria-pressed={answer.userReaction === "like"}
                    >
                      <ThumbsUp size={16} />
                      <strong>{Number(answer.likeCount || 0)}</strong>
                    </button>
                    <button
                      type="button"
                      disabled={!isAuthenticated}
                      title={!isAuthenticated ? "Sign in to react" : undefined}
                      className={`${styles.answerReactionButton}${answer.userReaction === "dislike" ? ` ${styles.dislikeActive}` : ""}`}
                      onClick={() =>
                        handleAnswerReaction(answer.answerId, "dislike")
                      }
                      aria-label="Dislike answer"
                      aria-pressed={answer.userReaction === "dislike"}
                    >
                      <ThumbsDown size={16} />
                      <strong>{Number(answer.dislikeCount || 0)}</strong>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Answer pagination */}
          {answerMeta?.hasNextPage && (
            <button
              type="button"
              className={styles.loadMoreButton}
              onClick={() => setAnswerPage((current) => current + 1)}
            >
              Load more answers
            </button>
          )}
        </section>

        {/* Post Answer */}
        <section className={styles.answerFormSection}>
          <h2>Your Answer</h2>

          {!isAuthenticated ? (
            <p className={styles.infoMessage}>
              Join the discussion by signing in.{" "}
              <Link to="/auth" state={{ from: location }}>
                Sign in
              </Link>
            </p>
          ) : isOwnQuestion ? (
            <p className={styles.infoMessage}>
              This is your topic, so you cannot post an answer to it. Feel free
              to add more details or update the question instead.
            </p>
          ) : question.isClosed ? (
            <p className={styles.infoMessage}>
              The author has closed this question, so it is no longer accepting
              answers.
            </p>
          ) : (
            <form onSubmit={handlePostAnswer}>
              <label htmlFor="answerText">Write your answer</label>

              <div className={styles.answerEditor}>
                <div
                  className={styles.answerToolbar}
                  aria-label="Answer formatting"
                >
                  <button
                    type="button"
                    aria-label="Bold"
                    title="Bold"
                    disabled={isPosting || isCheckingFit}
                    onClick={() => applyAnswerFormatting("**")}
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <Bold size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label="Italic"
                    title="Italic"
                    disabled={isPosting || isCheckingFit}
                    onClick={() => applyAnswerFormatting("*")}
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <Italic size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label="Inline code"
                    title="Inline code"
                    disabled={isPosting || isCheckingFit}
                    onClick={() => applyAnswerFormatting("`")}
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <Code2 size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label="Link"
                    title="Insert link"
                    disabled={isPosting || isCheckingFit}
                    onClick={applyAnswerLink}
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <Link2 size={15} />
                  </button>
                </div>

                <textarea
                  ref={answerTextRef}
                  id="answerText"
                  value={answerText}
                  onChange={handleAnswerChange}
                  onSelect={(event) => {
                    answerSelectionRef.current = {
                      start: event.currentTarget.selectionStart,
                      end: event.currentTarget.selectionEnd,
                    };
                  }}
                  placeholder="Share your knowledge and help answer this question..."
                  rows={8}
                  disabled={isPosting || isCheckingFit}
                />
              </div>

              <small>
                Minimum {MIN_ANSWER_LENGTH} characters.{" "}
                {answerText.trim().length} characters entered.
              </small>

              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}

              {success && (
                <p className={styles.success} role="status">
                  {success}
                </p>
              )}

              {/* AI Answer Fit feedback */}
              {fitFeedback && (
                <div
                  className={`${styles.fitPanel} ${
                    styles[getFitStyleKey(fitFeedback.level)] || ""
                  }`}
                >
                  <h3>AI Answer Fit: {fitFeedback.level || "Feedback"}</h3>

                  <p>{fitFeedback.note || "Your answer has been evaluated."}</p>
                </div>
              )}

              <div className={styles.formActions}>
                <button
                  type="button"
                  onClick={handleCheckAnswerFit}
                  disabled={isCheckingFit || isPosting}
                  className={styles.fitButton}
                >
                  {isCheckingFit ? "Checking Answer..." : "✨ Check Answer Fit"}
                </button>

                <button
                  type="submit"
                  disabled={isPosting || isCheckingFit}
                  className={styles.postButton}
                >
                  {isPosting ? "Posting..." : "Post Answer"}
                </button>
              </div>
            </form>
          )}
        </section>

        {isAuthenticated && (
          <aside className={styles.relatedAside}>
            <h2>Related Questions</h2>

            {isLoadingRelated ? (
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
                      <span className={styles.relatedExcerpt}>
                        {related.content}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

export default QuestionDetail;
