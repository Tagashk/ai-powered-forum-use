-- Run once against an existing forum database, after migrations 001-009.
-- This migration alters existing tables in place; do not rebuild them from schema.sql.
-- MySQL 8.0.16+ is required for enforced CHECK constraints.
-- Before running, back up the database, verify reports.target_id has no negative
-- values, and verify reports.target_type and notifications.type are NOT NULL
-- ENUMs without explicit defaults, as in the existing schema. MySQL DDL commits
-- implicitly: if a statement fails, inspect completed changes before resuming.
-- ALTER TABLE may rebuild internal storage and acquire metadata locks.

-- Strict mode prevents negative signed target IDs from being silently coerced
-- when converting to unsigned, even if the server normally runs non-strictly.
SET @private_messaging_original_sql_mode = @@SESSION.sql_mode;
SET SESSION sql_mode = CONCAT_WS(',', NULLIF(@@SESSION.sql_mode, ''), 'STRICT_ALL_TABLES');

-- Preserve every existing ENUM member and its character set/collation, appending
-- private_message only if absent. Existing indexes are retained by ALTER TABLE.
SET @private_messaging_ddl = NULL;
SELECT CONCAT(
  'ALTER TABLE `reports` MODIFY COLUMN `target_type` ',
  IF(LOCATE('''private_message''', COLUMN_TYPE) > 0, COLUMN_TYPE,
    CONCAT(LEFT(COLUMN_TYPE, CHAR_LENGTH(COLUMN_TYPE) - 1), ',''private_message'')')),
  ' CHARACTER SET `', CHARACTER_SET_NAME, '` COLLATE `', COLLATION_NAME,
  '` NOT NULL, MODIFY COLUMN `target_id` BIGINT UNSIGNED NOT NULL'
) INTO @private_messaging_ddl
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reports' AND COLUMN_NAME = 'target_type'
  AND DATA_TYPE = 'enum';
PREPARE private_messaging_stmt FROM @private_messaging_ddl;
EXECUTE private_messaging_stmt;
DEALLOCATE PREPARE private_messaging_stmt;
SET SESSION sql_mode = @private_messaging_original_sql_mode;

CREATE TABLE private_conversations (
  conversation_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_low_id INT NOT NULL,
  user_high_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_private_conversations_low FOREIGN KEY (user_low_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_private_conversations_high FOREIGN KEY (user_high_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT chk_private_conversations_order CHECK (user_low_id < user_high_id),
  UNIQUE KEY uniq_private_conversations_pair (user_low_id, user_high_id),
  INDEX idx_private_conversations_low_inbox (user_low_id, updated_at),
  INDEX idx_private_conversations_high_inbox (user_high_id, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE private_messages (
  message_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender_id INT NOT NULL,
  content TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  edited_at TIMESTAMP NULL DEFAULT NULL,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  read_at TIMESTAMP NULL DEFAULT NULL,
  CONSTRAINT fk_private_messages_conversation FOREIGN KEY (conversation_id) REFERENCES private_conversations(conversation_id) ON DELETE CASCADE,
  CONSTRAINT fk_private_messages_sender FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_private_messages_conversation_message (conversation_id, message_id),
  INDEX idx_private_messages_unread (conversation_id, read_at, sender_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE blocked_users (
  blocker_id INT NOT NULL,
  blocked_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT fk_blocked_users_blocker FOREIGN KEY (blocker_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_blocked_users_blocked FOREIGN KEY (blocked_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT chk_blocked_users_not_self CHECK (blocker_id <> blocked_id),
  INDEX idx_blocked_users_blocked (blocked_id, blocker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- No foreign keys to live conversations/messages: snapshots survive their deletion.
CREATE TABLE private_message_report_evidence (
  report_id BIGINT UNSIGNED PRIMARY KEY,
  conversation_id BIGINT UNSIGNED NOT NULL,
  message_id BIGINT UNSIGNED NULL,
  context_json JSON NOT NULL,
  captured_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_private_message_evidence_report FOREIGN KEY (report_id) REFERENCES reports(report_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @private_messaging_ddl = NULL;
SELECT CONCAT(
  'ALTER TABLE `notifications` MODIFY COLUMN `type` ',
  IF(LOCATE('''private_message''', COLUMN_TYPE) > 0, COLUMN_TYPE,
    CONCAT(LEFT(COLUMN_TYPE, CHAR_LENGTH(COLUMN_TYPE) - 1), ',''private_message'')')),
  ' CHARACTER SET `', CHARACTER_SET_NAME, '` COLLATE `', COLLATION_NAME,
  '` NOT NULL, ADD COLUMN `private_message_id` BIGINT UNSIGNED NULL',
  ', ADD UNIQUE KEY `uniq_notifications_private_message` (`private_message_id`)',
  ', ADD CONSTRAINT `fk_notifications_private_message` FOREIGN KEY (`private_message_id`)',
  ' REFERENCES `private_messages` (`message_id`) ON DELETE CASCADE'
) INTO @private_messaging_ddl
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'type'
  AND DATA_TYPE = 'enum';
PREPARE private_messaging_stmt FROM @private_messaging_ddl;
EXECUTE private_messaging_stmt;
DEALLOCATE PREPARE private_messaging_stmt;

SET @private_messaging_ddl = NULL;
SET @private_messaging_original_sql_mode = NULL;