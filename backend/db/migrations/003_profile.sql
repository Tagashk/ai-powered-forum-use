-- User profile fields
-- Safe to run more than once.

SET @avatar_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'avatar_url'
);
SET @avatar_sql := IF(@avatar_exists = 0,
  'ALTER TABLE users ADD COLUMN avatar_url VARCHAR(2048) NULL DEFAULT NULL',
  'SELECT ''users.avatar_url already exists'' AS info');
PREPARE migration_step FROM @avatar_sql;
EXECUTE migration_step;
DEALLOCATE PREPARE migration_step;

SET @bio_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'bio'
);
SET @bio_sql := IF(@bio_exists = 0,
  'ALTER TABLE users ADD COLUMN bio VARCHAR(500) NULL DEFAULT NULL',
  'SELECT ''users.bio already exists'' AS info');
PREPARE migration_step FROM @bio_sql;
EXECUTE migration_step;
DEALLOCATE PREPARE migration_step;

SET @verified_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'email_verified_at'
);
SET @verified_sql := IF(@verified_exists = 0,
  'ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMP NULL DEFAULT NULL',
  'SELECT ''users.email_verified_at already exists'' AS info');
PREPARE migration_step FROM @verified_sql;
EXECUTE migration_step;
DEALLOCATE PREPARE migration_step;

SET @token_version_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'token_version'
);
SET @token_version_sql := IF(@token_version_exists = 0,
  'ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0',
  'SELECT ''users.token_version already exists'' AS info');
PREPARE migration_step FROM @token_version_sql;
EXECUTE migration_step;
DEALLOCATE PREPARE migration_step;

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  purpose ENUM('verify_email', 'reset_password') NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  UNIQUE KEY uniq_auth_tokens_hash (token_hash),
  INDEX idx_auth_tokens_user_purpose (user_id, purpose, used_at),
  INDEX idx_auth_tokens_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
