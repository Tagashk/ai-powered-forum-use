import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { questionService } from "../services/question/question.service.js";
import styles from "./post-question.module.css";

function PostQuestion() {
  const navigate = useNavigate();

  // Form state
  const [formData, setFormData] = useState({
    title: "",
    content: "",
  });

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCoaching, setIsCoaching] = useState(false);

  // Feedback and messages
  const [coachFeedback, setCoachFeedback] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Handle form input changes
  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    setError("");
    setSuccess("");
    setCoachFeedback(null);
  };

  // Validate question
  const validateForm = () => {
    if (formData.title.trim().length < 5) {
      setError("Title must be at least 5 characters long.");
      return false;
    }

    if (formData.content.trim().length < 10) {
      setError("Question content must be at least 10 characters long.");
      return false;
    }

    return true;
  };

  // Submit question
  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!validateForm()) return;

    try {
      setIsSubmitting(true);

      const question = await questionService.createQuestion({
        title: formData.title.trim(),
        content: formData.content.trim(),
      });

      const questionHash = question?.questionHash;

      if (!questionHash) {
        throw new Error(
          "Question was created, but the question hash was not returned.",
        );
      }

      navigate(`/questions/${questionHash}`);
    } catch (err) {
      setError(err.message || "Unable to create your question.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Request AI feedback
  const handleGetFeedback = async () => {
    setError("");
    setSuccess("");
    setCoachFeedback(null);

    if (!validateForm()) return;

    try {
      setIsCoaching(true);

      const response = await questionService.generateQuestionDraftCoach({
        title: formData.title.trim(),
        content: formData.content.trim(),
      });

      setCoachFeedback(response?.data ?? response);
    } catch (err) {
      setError(err.message || "Unable to get AI feedback.");
    } finally {
      setIsCoaching(false);
    }
  };

  // Extract tips from the AI response
  const tips = Array.isArray(coachFeedback?.tips) ? coachFeedback.tips : [];

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <div className={styles.header}>
          <Link to="/dashboard" className={styles.backLink}>
            ← Back to Dashboard
          </Link>

          <h1>Ask a Question</h1>

          <p>Share your question with the community and get helpful answers.</p>
        </div>

        <div className={styles.content}>
          {/* Question form */}
          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.formGroup}>
              <label htmlFor="title">Question Title</label>

              <input
                type="text"
                id="title"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="What's your programming question?"
                maxLength={255}
                disabled={isSubmitting}
              />

              <small>Minimum 5 characters. Be clear and specific.</small>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="content">Question Details</label>

              <textarea
                id="content"
                name="content"
                value={formData.content}
                onChange={handleChange}
                placeholder="Explain your question in detail..."
                rows={9}
                disabled={isSubmitting}
              />

              <small>
                Minimum 10 characters. Include relevant details and examples.
              </small>
            </div>

            {error && (
              <div className={styles.errorMessage} role="alert">
                {error}
              </div>
            )}

            {success && (
              <div className={styles.successMessage} role="status">
                {success}
              </div>
            )}

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.coachButton}
                onClick={handleGetFeedback}
                disabled={isCoaching || isSubmitting}
              >
                {isCoaching ? "Getting Feedback..." : "✨ Get AI Feedback"}
              </button>

              <button
                type="submit"
                className={styles.submitButton}
                disabled={isSubmitting || isCoaching}
              >
                {isSubmitting ? "Posting Question..." : "Post Question"}
              </button>
            </div>
          </form>

          {/* AI Draft Coach panel */}
          <aside className={styles.coachPanel}>
            <div className={styles.coachHeader}>
              <span className={styles.aiIcon}>✨</span>
              <div>
                <h2>AI Draft Coach</h2>
                <p>Improve your question before posting.</p>
              </div>
            </div>

            {!coachFeedback && (
              <div className={styles.emptyCoach}>
                <p>
                  Your AI assistant can review your draft and suggest ways to
                  make your question clearer and more useful.
                </p>

                <ul>
                  <li>Improve your question title.</li>
                  <li>Make your explanation clearer.</li>
                  <li>Identify missing information.</li>
                  <li>Suggest helpful details to include.</li>
                </ul>
              </div>
            )}

            {coachFeedback && (
              <div className={styles.feedback}>
                {coachFeedback.summary && (
                  <div className={styles.summary}>
                    <h3>Overall Feedback</h3>
                    <p>{coachFeedback.summary}</p>
                  </div>
                )}

                <h3>Suggestions</h3>

                {tips.length > 0 ? (
                  <ul>
                    {tips.map((tip, index) => (
                      <li key={index}>
                        {typeof tip === "string"
                          ? tip
                          : tip.message ||
                            tip.suggestion ||
                            JSON.stringify(tip)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Feedback received. Your draft is ready for review.</p>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

export default PostQuestion;
