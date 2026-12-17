-- Private bookmarks and user-owned collections for questions and answers.
-- Safe to apply repeatedly. Existing content remains unchanged.

CREATE TABLE IF NOT EXISTS question_bookmarks (
  user_id INT NOT NULL,
  question_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, question_id),
  CONSTRAINT fk_question_bookmarks_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_question_bookmarks_question FOREIGN KEY (question_id)
    REFERENCES questions(question_id) ON DELETE CASCADE,
  INDEX idx_question_bookmarks_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS answer_bookmarks (
  user_id INT NOT NULL,
  answer_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, answer_id),
  CONSTRAINT fk_answer_bookmarks_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_answer_bookmarks_answer FOREIGN KEY (answer_id)
    REFERENCES answers(answer_id) ON DELETE CASCADE,
  INDEX idx_answer_bookmarks_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS collections (
  collection_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_collections_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  UNIQUE KEY uniq_collections_owner_name (user_id, name),
  INDEX idx_collections_owner_updated (user_id, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS collection_questions (
  collection_id BIGINT UNSIGNED NOT NULL,
  question_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_id, question_id),
  CONSTRAINT fk_collection_questions_collection FOREIGN KEY (collection_id)
    REFERENCES collections(collection_id) ON DELETE CASCADE,
  CONSTRAINT fk_collection_questions_question FOREIGN KEY (question_id)
    REFERENCES questions(question_id) ON DELETE CASCADE,
  INDEX idx_collection_questions_question (question_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS collection_answers (
  collection_id BIGINT UNSIGNED NOT NULL,
  answer_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_id, answer_id),
  CONSTRAINT fk_collection_answers_collection FOREIGN KEY (collection_id)
    REFERENCES collections(collection_id) ON DELETE CASCADE,
  CONSTRAINT fk_collection_answers_answer FOREIGN KEY (answer_id)
    REFERENCES answers(answer_id) ON DELETE CASCADE,
  INDEX idx_collection_answers_answer (answer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
