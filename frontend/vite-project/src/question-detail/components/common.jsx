// Small building blocks shared by the question card and answer cards.
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bookmark,
  Heart,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

import styles from "../question-detail.module.css";

export function StatusMessages({ error, success }) {
  return (
    <>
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
    </>
  );
}

export function AuthorName({ userId, name }) {
  const displayName = name || "Community member";
  return userId ? (
    <Link to={`/users/${encodeURIComponent(userId)}`}>{displayName}</Link>
  ) : (
    displayName
  );
}

export function FollowButton({ userId, follow }) {
  if (!follow.canFollow(userId)) return null;
  const following = follow.isFollowing(userId);

  return (
    <button
      type="button"
      className={styles.shareButton}
      disabled={follow.busy}
      aria-pressed={following}
      onClick={() => follow.toggle(userId)}
    >
      {following ? "Following" : "Follow developer"}
    </button>
  );
}

export function BookmarkButton({ targetType, targetId, bookmarks }) {
  const saved = bookmarks.isSaved(targetType, targetId);

  return (
    <button
      type="button"
      className={styles.shareButton}
      disabled={bookmarks.isBusy(targetType, targetId)}
      aria-pressed={saved}
      onClick={() => bookmarks.toggle(targetType, targetId)}
    >
      <Bookmark size={14} />
      {saved ? "Saved" : "Save"}
    </button>
  );
}

export function ReportButton({ targetType, targetId, reports }) {
  return (
    <button
      type="button"
      className={styles.shareButton}
      disabled={reports.isReporting}
      onClick={() => reports.report({ targetType, targetId })}
    >
      <AlertTriangle size={14} /> Report
    </button>
  );
}

const REACTION_VARIANTS = {
  question: {
    container: styles.questionVoting,
    button: styles.questionReactionButton,
    iconSize: 17,
  },
  answer: {
    container: styles.answerVotingBottom,
    button: styles.answerReactionButton,
    iconSize: 16,
  },
};

const REACTIONS = [
  { reaction: "love", label: "Love", Icon: Heart, countKey: "loveCount", activeClass: styles.loveActive },
  { reaction: "like", label: "Like", Icon: ThumbsUp, countKey: "likeCount", activeClass: styles.likeActive },
  { reaction: "dislike", label: "Dislike", Icon: ThumbsDown, countKey: "dislikeCount", activeClass: styles.dislikeActive },
];

// Love / like / dislike buttons. `kind` is "question" or "answer".
export function ReactionBar({ kind, target, disabled, onReact }) {
  const variant = REACTION_VARIANTS[kind];

  return (
    <div className={variant.container}>
      {REACTIONS.map(({ reaction, label, Icon, countKey, activeClass }) => {
        const active = target.userReaction === reaction;
        return (
          <button
            key={reaction}
            type="button"
            disabled={disabled}
            title={disabled ? "Sign in to react" : undefined}
            className={`${variant.button}${active ? ` ${activeClass}` : ""}`}
            onClick={() => onReact(reaction)}
            aria-label={`${label} ${kind}`}
            aria-pressed={active}
          >
            {reaction === "love" ? (
              <Icon
                size={variant.iconSize}
                fill={active ? "currentColor" : "none"}
              />
            ) : (
              <Icon size={variant.iconSize} />
            )}
            <strong>{Number(target[countKey] || 0)}</strong>
          </button>
        );
      })}
    </div>
  );
}
