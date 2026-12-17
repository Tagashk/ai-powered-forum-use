// Minimum answer length
export const MIN_ANSWER_LENGTH = 20;

export function normalizeAnswer(answer = {}) {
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

export function getFitStyleKey(level = "") {
  const normalized = String(level).trim().toLowerCase();

  if (normalized === "good") return "good";
  if (normalized === "partially good" || normalized === "fair")
    return "partiallygood";
  if (normalized === "weak" || normalized === "needs work") return "weak";
  return "";
}
