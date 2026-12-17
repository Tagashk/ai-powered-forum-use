-- Topic and developer follow relations for personalized question feeds.

CREATE TABLE IF NOT EXISTS tag_follows (
  user_id INT NOT NULL,
  tag_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, tag_id),
  CONSTRAINT fk_tag_follows_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_tag_follows_tag FOREIGN KEY (tag_id)
    REFERENCES tags(tag_id) ON DELETE CASCADE,
  INDEX idx_tag_follows_tag_user (tag_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_follows (
  follower_id INT NOT NULL,
  followed_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (follower_id, followed_id),
  CONSTRAINT fk_user_follows_follower FOREIGN KEY (follower_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_user_follows_followed FOREIGN KEY (followed_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT chk_user_follows_not_self CHECK (follower_id <> followed_id),
  INDEX idx_user_follows_followed (followed_id, follower_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
