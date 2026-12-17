-- Run once against an existing forum database.
-- New installations should use db/schema.sql directly.

SET @database_name = DATABASE();

SET @column_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @database_name
    AND TABLE_NAME = 'answers'
    AND COLUMN_NAME = 'is_accepted'
);
SET @sql = IF(@column_exists = 0,
  'ALTER TABLE answers ADD COLUMN is_accepted TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1');
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;

SET @column_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @database_name
    AND TABLE_NAME = 'answers'
    AND COLUMN_NAME = 'accepted_at'
);
SET @sql = IF(@column_exists = 0,
  'ALTER TABLE answers ADD COLUMN accepted_at TIMESTAMP NULL',
  'SELECT 1');
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;

SET @column_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @database_name
    AND TABLE_NAME = 'answers'
    AND COLUMN_NAME = 'accepted_by'
);
SET @sql = IF(@column_exists = 0,
  'ALTER TABLE answers ADD COLUMN accepted_by INT NULL',
  'SELECT 1');
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;

SET @fk_exists = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = @database_name
    AND TABLE_NAME = 'answers'
    AND CONSTRAINT_NAME = 'fk_answers_accepted_by'
);
SET @sql = IF(@fk_exists = 0,
  'ALTER TABLE answers ADD CONSTRAINT fk_answers_accepted_by FOREIGN KEY (accepted_by) REFERENCES users(user_id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;

SET @index_exists = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @database_name
    AND TABLE_NAME = 'answers'
    AND INDEX_NAME = 'idx_answers_accepted'
);
SET @sql = IF(@index_exists = 0,
  'CREATE INDEX idx_answers_accepted ON answers(is_accepted)',
  'SELECT 1');
PREPARE statement FROM @sql;
EXECUTE statement;
DEALLOCATE PREPARE statement;

CREATE TABLE IF NOT EXISTS answer_votes (
  vote_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  answer_id INT NOT NULL,
  user_id INT NOT NULL,
  vote TINYINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (answer_id) REFERENCES answers(answer_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  UNIQUE KEY uniq_answer_votes_answer_user (answer_id, user_id),
  INDEX idx_answer_votes_answer (answer_id),
  CHECK (vote IN (-1, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
