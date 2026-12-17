import { questionService } from "../../services/question/question.service.js";
import { answerService } from "../../services/answer/answer.service.js";

// Love / like / dislike reactions on the question and its answers.
export function useReactions({
  question,
  setQuestion,
  answers,
  setAnswers,
  setError,
}) {
  const reactToQuestion = async (reaction) => {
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

  const reactToAnswer = async (answerId, reaction) => {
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

  return { reactToQuestion, reactToAnswer };
}
