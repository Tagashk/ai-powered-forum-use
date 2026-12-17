/**
 * Dashboard: default home after login; question list, quick actions, URL-driven search.
 * Data: `questionService` (keyword `q`, semantic `semantic`, or full list).
 */

import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Clock,
  Library,
  MessageCircle,
  MessageSquare,
  MessagesSquare,
  PenSquare,
  UserRound,
} from "lucide-react";
import { useAuth } from "../../contexts/use-auth.js";
import { questionService } from "../../services/question/question.service";
import { followService } from "../../services/follow/follow.service.js";
import { isAuthoredByUser, timeAgo } from "../../lib/utils";
import ui from "../../styles/pageStates.module.css";
import styles from "./Dashboard.module.css";

const QUICK_ACTIONS = [
  {
    to: "/questions/ask",
    icon: PenSquare,
    label: "New question",
    value: "Ask",
    foot: "Share context and what you tried",
  },
  {
    to: "/my-questions",
    icon: Library,
    label: "Your topics",
    value: "Browse",
    foot: "Threads you authored",
  },
  {
    to: "/rag-documents",
    icon: BookOpen,
    label: "Knowledge base",
    value: "Explore",
    foot: "Library, uploads and context",
  },
];

/** Initials for the avatar bubble, e.g. "Abebe Kebede" -> "AK". */
function getInitials(author) {
  const first = author?.firstName?.trim()?.[0] ?? "";
  const last = author?.lastName?.trim()?.[0] ?? "";
  return (first + last).toUpperCase() || "?";
}

/** Stable hue from the author id so each person keeps the same avatar color. */
function avatarColor(author) {
  const seed = String(author?.id ?? author?.firstName ?? "0");
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // Golden-angle spread keeps neighbouring ids visibly different.
  return `hsl(${Math.round(hash * 137.508) % 360}, 70%, 75%)`;
}

function QuestionCard({ question, isMine }) {
  const { author, answerCount = 0 } = question;
  const authorName = isMine
    ? "You"
    : [author?.firstName, author?.lastName].filter(Boolean).join(" ") ||
      "Unknown";

  return (
    <li>
      <Link
        to={`/questions/${question.questionHash}`}
        className={`${styles.card} ${isMine ? styles["card--mine"] : ""}`}
      >
        <span
          className={styles.card__avatar}
          style={{ backgroundColor: avatarColor(author) }}
          aria-hidden
        >
          {getInitials(author)}
        </span>
        <span className={styles.card__body}>
          <span className={styles.card__top}>
            <span className={styles.card__title}>{question.title}</span>
            {isMine && <span className={styles.card__badge}>Yours</span>}
            {question.isClosed && (
              <span className={styles.card__closedBadge}>Closed</span>
            )}
          </span>
          <span className={styles.card__excerpt}>{question.content}</span>
          <span className={styles.card__meta}>
            <span className={styles.card__replies}>
              <MessageSquare size={12} aria-hidden />
              {answerCount} {answerCount === 1 ? "reply" : "replies"}
            </span>
            <span>
              {timeAgo(question.createdAt)} by {authorName}
            </span>
          </span>
          {question.tags.length > 0 && (
            <span className={styles.card__tags}>
              {question.tags.map((tag) => (
                <span className={styles.card__tag} key={tag}>
                  {tag}
                </span>
              ))}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const location = useLocation();

  // Stat cards animate on click; quick-action links retain normal navigation.
  const [popped, setPopped] = useState(null);
  const pop = useCallback((key) => setPopped((cur) => cur ?? key), []);
  const endPop = (e) => {
    if (e.target === e.currentTarget) setPopped(null);
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const keyword = searchParams.get("q")?.trim() || "";
  const semantic = searchParams.get("semantic")?.trim() || "";
  const selectedTag = searchParams.get("tag")?.trim().toLowerCase() || "";
  const isSearching = Boolean(keyword || semantic);
  const personalized =
    searchParams.get("feed") === "following" && !isSearching && !selectedTag;
  const [following, setFollowing] = useState({ tags: [], developers: [] });
  const [followError, setFollowError] = useState("");
  const [followBusy, setFollowBusy] = useState("");
  const [followVersion, setFollowVersion] = useState(0);
  const [feedFilter, setFeedFilter] = useState("all");
  const searchKey = `${location.key}|${keyword}|${semantic}|${selectedTag}|${personalized}|${followVersion}`;
  const [pagination, setPagination] = useState({ key: "", page: 1 });
  const page = pagination.key === searchKey ? pagination.page : 1;
  const setPage = (nextPage) => {
    setPagination((previous) => ({
      key: searchKey,
      page:
        typeof nextPage === "function"
          ? nextPage(previous.key === searchKey ? previous.page : 1)
          : nextPage,
    }));
  };
  const [tagOptions, setTagOptions] = useState([]);

  useEffect(() => {
    let active = true;
    followService
      .getSettings()
      .then((data) => {
        if (active) setFollowing(data);
      })
      .catch((err) => {
        if (active) setFollowError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    questionService
      .getQuestionTags()
      .then((tags) => {
        if (!cancelled) setTagOptions(tags);
      })
      .catch(() => {
        if (!cancelled) setTagOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // One result per request key; loading is derived (no setState in the effect body).
  const requestKey = `${semantic ? "semantic" : personalized ? "following" : "keyword"}:${semantic || keyword}:tag:${selectedTag}:v:${personalized ? followVersion : 0}`;
  const [result, setResult] = useState({
    key: null,
    questions: [],
    meta: null,
    error: "",
  });
  const isLoading = result.key !== requestKey;
  const questions = useMemo(
    () => (isLoading ? [] : result.questions),
    [isLoading, result.questions],
  );
  const error = isLoading ? "" : result.error;
  const paginationMeta = result.meta;

  // Refetch whenever the URL search or page changes; ignore stale responses.
  useEffect(() => {
    let cancelled = false;

    const request = semantic
      ? questionService.searchQuestionsSemantic(semantic, {
          k: 20,
          tag: selectedTag,
        })
      : personalized
        ? questionService.getPersonalizedFeedPage({ page, limit: 20 })
        : questionService.getQuestionsPage({
            search: keyword,
            tag: selectedTag,
            page,
            limit: 20,
          });

    request
      .then((data) => {
        if (cancelled) return;

        if (semantic) {
          setResult({
            key: requestKey,
            questions: data,
            meta: null,
            error: "",
          });
          return;
        }

        setResult((previous) => ({
          key: requestKey,
          questions:
            page === 1
              ? data.questions
              : [...previous.questions, ...data.questions].filter(
                  (question, index, all) =>
                    all.findIndex(
                      (item) =>
                        (item.questionHash || item.id) ===
                        (question.questionHash || question.id),
                    ) === index,
                ),
          meta: data.meta,
          error: "",
        }));
      })
      .catch((err) => {
        if (!cancelled)
          setResult((previous) => ({
            key: requestKey,
            questions: page === 1 ? [] : previous.questions,
            meta: previous.meta,
            error: err.message || "Failed to load questions.",
          }));
      });

    return () => {
      cancelled = true;
    };
  }, [keyword, semantic, requestKey, page, selectedTag, personalized]);

  const handleTagChange = (event) => {
    const nextTag = event.target.value;
    const nextParams = new URLSearchParams(searchParams);
    if (nextTag) nextParams.set("tag", nextTag);
    else nextParams.delete("tag");
    nextParams.delete("feed");
    setSearchParams(nextParams);
  };

  const changeFeed = (mode) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("q");
    nextParams.delete("semantic");
    nextParams.delete("tag");
    if (mode === "following") nextParams.set("feed", "following");
    else nextParams.delete("feed");
    setSearchParams(nextParams);
    setFeedFilter("all");
  };

  const toggleFollow = async (type, item) => {
    const key = `${type}:${item.id}`;
    setFollowBusy(key);
    setFollowError("");
    try {
      if (type === "tag") {
        await followService.setTagFollow(item.id, !Number(item.isFollowing));
        setFollowing((previous) => ({
          ...previous,
          tags: previous.tags.map((tag) =>
            tag.id === item.id
              ? { ...tag, isFollowing: !Number(tag.isFollowing) }
              : tag,
          ),
        }));
      } else {
        await followService.setDeveloperFollow(item.id, false);
        setFollowing((previous) => ({
          ...previous,
          developers: previous.developers.filter(
            (developer) => developer.id !== item.id,
          ),
        }));
      }
      setFollowVersion((value) => value + 1);
    } catch (err) {
      setFollowError(err.message);
    } finally {
      setFollowBusy("");
    }
  };

  const stats = useMemo(
    () => ({
      questions: questions.length,
      replies: questions.reduce((sum, q) => sum + (q.answerCount || 0), 0),
      unanswered: questions.filter((q) => !q.answerCount).length,
      yours: questions.filter((q) => isAuthoredByUser(q, user)).length,
    }),
    [questions, user],
  );

  const filteredQuestions = useMemo(() => {
    switch (feedFilter) {
      case "answered":
        return questions.filter((q) => (q.answerCount || 0) > 0);
      case "unanswered":
        return questions.filter((q) => !(q.answerCount || 0));
      case "mine":
        return questions.filter((q) => isAuthoredByUser(q, user));
      default:
        return questions;
    }
  }, [feedFilter, questions, user]);

  const pct = (n) =>
    stats.questions ? Math.round((n / stats.questions) * 100) : 0;
  const statCards = [
    {
      label: "Questions",
      value: stats.questions,
      icon: MessagesSquare,
      foot: stats.questions - stats.unanswered,
      footText: "answered",
      filter: "all",
    },
    {
      label: "Replies",
      value: stats.replies,
      icon: MessageCircle,
      foot: stats.questions
        ? (stats.replies / stats.questions).toFixed(1)
        : "0.0",
      footText: "per thread",
      filter: "answered",
    },
    {
      label: "Unanswered",
      value: stats.unanswered,
      icon: Clock,
      foot: `${pct(stats.unanswered)}%`,
      footText: "still need an answer",
      filter: "unanswered",
    },
    {
      label: "Yours",
      value: stats.yours,
      icon: UserRound,
      foot: `${pct(stats.yours)}%`,
      footText: "of this feed",
      filter: "mine",
    },
  ];

  const firstName = user?.firstName?.trim();
  const welcomeLine = firstName
    ? `Good to see you, ${firstName}.`
    : "Welcome to the forum.";

  let feedBadge = "Newest threads";
  let feedSubtitle = "Your threads use a slim left accent in this list.";
  if (semantic) {
    feedBadge = "AI matches";
    feedSubtitle = `Questions conceptually similar to “${semantic}”.`;
  } else if (keyword) {
    feedBadge = "Search results";
    feedSubtitle = `Questions matching “${keyword}”.`;
  } else if (personalized && feedFilter === "all") {
    feedBadge = "Following";
    feedSubtitle =
      "Questions from followed developers first, then followed topics.";
  } else if (feedFilter === "answered") {
    feedBadge = "Answered";
    feedSubtitle = "Showing threads that already have at least one reply.";
  } else if (feedFilter === "unanswered") {
    feedBadge = "Unanswered";
    feedSubtitle = "Showing threads that still need a first answer.";
  } else if (feedFilter === "mine") {
    feedBadge = "Your threads";
    feedSubtitle = "Showing questions authored by you.";
  }

  let feedContent;
  if (isLoading) {
    feedContent = (
      <div
        className={`${ui.pageStates__message} ${ui["pageStates__message--loading"]}`}
      >
        Loading recent questions...
      </div>
    );
  } else if (error) {
    feedContent = (
      <div className={styles.feed__state}>
        <div
          role="alert"
          className={`${ui.pageStates__message} ${ui["pageStates__message--error"]}`}
        >
          {error}
        </div>
      </div>
    );
  } else if (filteredQuestions.length === 0) {
    feedContent = (
      <div className={styles.feed__state}>
        <div
          className={`${ui.pageStates__message} ${ui["pageStates__message--empty"]}`}
        >
          {isSearching
            ? "No questions found. Try different words or another search mode."
            : feedFilter !== "all"
              ? "No questions match this filter yet."
              : personalized
                ? "No matching questions yet. Follow topics or developers to personalize your feed."
                : "No questions found. Be the first to ask!"}
        </div>
      </div>
    );
  } else {
    feedContent = (
      <>
        <ul className={styles.list}>
          {filteredQuestions.map((q) => (
            <QuestionCard
              key={q.questionHash || q.id}
              question={q}
              isMine={isAuthoredByUser(q, user)}
            />
          ))}
        </ul>
        {!semantic && paginationMeta?.hasNextPage && (
          <button
            type="button"
            className={styles.loadMoreButton}
            onClick={() => setPage((current) => current + 1)}
            disabled={isLoading}
          >
            Load more questions
          </button>
        )}
      </>
    );
  }

  return (
    <div className={styles.dashboard}>
      <section className={`${styles.hero} ${styles.glass} ${styles.glassBlur}`}>
        <p className={styles.hero__eyebrow}>Forum home</p>
        <h1 className={styles.hero__title}>{welcomeLine}</h1>
        <p className={styles.hero__lead}>
          Start a topic, revisit your own threads, or skim the live feed. Search
          above works from any page once you are back on Home.
        </p>

        <div className={styles.actions}>
          {QUICK_ACTIONS.map(({ to, icon, label, value, foot }) => (
            <Link
              key={to}
              to={to}
              className={`${styles.stat} ${styles.statLink} ${styles.glass} ${
                styles.glassInteractive
              } ${popped === to ? styles.popped : ""}`}
            >
              <span className={styles.stat__icon} aria-hidden>
                {createElement(icon, { size: 20 })}
              </span>
              <span className={styles.stat__main}>
                <span className={styles.stat__label}>{label}</span>
                <strong className={styles.stat__value}>{value}</strong>
              </span>
              <span className={styles.stat__foot} title={foot}>
                {foot}
              </span>
            </Link>
          ))}
        </div>

        {!isSearching &&
          (isLoading
            ? !error && (
                <p className={styles.hero__note}>
                  Loading snapshot for the list below...
                </p>
              )
            : !error && (
                <div className={styles.snapshot}>
                  <p className={styles.hero__note}>
                    Figures below describe the newest threads in this feed (up
                    to 100 from the API).
                  </p>
                  <ul className={styles.stats}>
                    {statCards.map(
                      ({ label, value, icon, foot, footText, filter }) => (
                        <li key={label}>
                          <button
                            type="button"
                            className={`${styles.statButton} ${styles.stat} ${styles.glass} ${
                              popped === label ? styles.popped : ""
                            } ${
                              feedFilter === filter
                                ? styles["statButton--active"]
                                : ""
                            }`}
                            onClick={() => {
                              pop(label);
                              setFeedFilter(filter);
                            }}
                            onAnimationEnd={endPop}
                            aria-pressed={feedFilter === filter}
                          >
                            <span className={styles.stat__icon} aria-hidden>
                              {createElement(icon, { size: 20 })}
                            </span>
                            <span className={styles.stat__main}>
                              <span className={styles.stat__label}>
                                {label}
                              </span>
                              <strong className={styles.stat__value}>
                                {value}
                              </strong>
                            </span>
                            <span className={styles.stat__foot}>
                              {foot} {footText}
                            </span>
                          </button>
                        </li>
                      ),
                    )}
                  </ul>
                </div>
              ))}
      </section>

      <section
        className={`${styles.feed} ${styles.glass} ${styles.glassBlur}`}
        aria-live="polite"
      >
        <header className={styles.feed__header}>
          <div>
            <h2 className={styles.feed__title}>Discussion feed</h2>
            <p className={styles.feed__subtitle}>{feedSubtitle}</p>
          </div>
          <div className={styles.feed__tools}>
            <label className={styles.tagFilterLabel} htmlFor="feed-mode">
              Feed
            </label>
            <select
              id="feed-mode"
              className={styles.tagFilter}
              value={personalized ? "following" : "all"}
              onChange={(event) => changeFeed(event.target.value)}
            >
              <option value="all">All questions</option>
              <option value="following">Following</option>
            </select>
            <label
              className={styles.tagFilterLabel}
              htmlFor="question-tag-filter"
            >
              Topic
            </label>
            <select
              id="question-tag-filter"
              className={styles.tagFilter}
              value={selectedTag}
              onChange={handleTagChange}
            >
              <option value="">All topics</option>
              {tagOptions.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
            <span className={styles.feed__badge}>{feedBadge}</span>
          </div>
        </header>
        {feedContent}
      </section>
      <section
        className={styles.followPanel}
        aria-labelledby="follow-topics-title"
      >
        <h2 id="follow-topics-title">Personalize your feed</h2>
        <p>
          Follow topics here, and follow developers from their questions and
          answers.
        </p>
        {followError && <p role="alert">{followError}</p>}
        <div className={styles.followTags}>
          {following.tags.map((tag) => (
            <button
              type="button"
              key={tag.id}
              disabled={Boolean(followBusy)}
              aria-pressed={Boolean(Number(tag.isFollowing))}
              onClick={() => toggleFollow("tag", tag)}
            >
              {Number(tag.isFollowing) ? "✓ " : "+ "}
              {tag.name}
            </button>
          ))}
          {!following.tags.length && <span>No topics available yet.</span>}
        </div>
        {following.developers.length > 0 && (
          <div className={styles.followDevelopers}>
            <strong>Following developers</strong>
            {following.developers.map((developer) => (
              <button
                key={developer.id}
                type="button"
                disabled={Boolean(followBusy)}
                onClick={() => toggleFollow("user", developer)}
                aria-label={`Unfollow ${developer.firstName} ${developer.lastName}`}
              >
                {developer.firstName} {developer.lastName} ×
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
