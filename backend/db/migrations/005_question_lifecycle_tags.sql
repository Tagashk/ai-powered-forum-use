-- Question lifecycle controls and normalized topic tags.
-- Safe to run more than once.

SET @is_closed_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'questions'
    AND column_name = 'is_closed'
);
SET @is_closed_sql := IF(@is_closed_exists = 0,
  'ALTER TABLE questions ADD COLUMN is_closed TINYINT(1) NOT NULL DEFAULT 0 AFTER moderation_status',
  'SELECT ''questions.is_closed already exists'' AS info');
PREPARE migration_step FROM @is_closed_sql;
EXECUTE migration_step;
DEALLOCATE PREPARE migration_step;

CREATE TABLE IF NOT EXISTS tags (
  tag_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(32) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tags_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS question_tags (
  question_id INT NOT NULL,
  tag_id INT NOT NULL,
  PRIMARY KEY (question_id, tag_id),
  FOREIGN KEY (question_id) REFERENCES questions(question_id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(tag_id) ON DELETE CASCADE,
  INDEX idx_question_tags_tag (tag_id, question_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
