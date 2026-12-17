-- Snapshots of the state immediately before a content edit or restore.
CREATE TABLE IF NOT EXISTS question_revisions (
  revision_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  question_id INT NOT NULL,
  editor_id INT NULL,
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  tags JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (question_id) REFERENCES questions(question_id) ON DELETE CASCADE,
  FOREIGN KEY (editor_id) REFERENCES users(user_id) ON DELETE SET NULL,
  INDEX idx_question_revisions_question (question_id, revision_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS answer_revisions (
  revision_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  answer_id INT NOT NULL,
  editor_id INT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (answer_id) REFERENCES answers(answer_id) ON DELETE CASCADE,
  FOREIGN KEY (editor_id) REFERENCES users(user_id) ON DELETE SET NULL,
  INDEX idx_answer_revisions_answer (answer_id, revision_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;