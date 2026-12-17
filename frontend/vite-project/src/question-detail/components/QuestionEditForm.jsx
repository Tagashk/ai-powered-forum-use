import styles from "../question-detail.module.css";

// Inline form the author uses to edit their question's title, details and tags.
export default function QuestionEditForm({ owner }) {
  const { draft, updateDraft, save, cancelEdit, isUpdating } = owner;

  return (
    <form className={styles.questionEditForm} onSubmit={save}>
      <label htmlFor="edit-question-title">Title</label>
      <input
        id="edit-question-title"
        value={draft.title}
        onChange={(event) => updateDraft("title", event.target.value)}
        maxLength={255}
        required
        minLength={5}
      />
      <label htmlFor="edit-question-content">Details</label>
      <textarea
        id="edit-question-content"
        value={draft.content}
        onChange={(event) => updateDraft("content", event.target.value)}
        minLength={10}
        required
        rows={8}
      />
      <label htmlFor="edit-question-tags">Topics</label>
      <input
        id="edit-question-tags"
        value={draft.tags}
        onChange={(event) => updateDraft("tags", event.target.value)}
        placeholder="javascript, react, node.js"
      />
      <small>Use up to 5 comma-separated tags.</small>
      <div className={styles.questionEditActions}>
        <button type="submit" disabled={isUpdating}>
          {isUpdating ? "Saving…" : "Save changes"}
        </button>
        <button type="button" disabled={isUpdating} onClick={cancelEdit}>
          Cancel
        </button>
      </div>
    </form>
  );
}
