DROP TABLE IF EXISTS `question_votes`;
CREATE TABLE `question_votes` (
    `question_id` INT NOT NULL,
    `user_id` INT NOT NULL,
    `vote` TINYINT NOT NULL,
    `reaction_type` VARCHAR(16) NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (`question_id`) REFERENCES `questions`(`question_id`) ON DELETE CASCADE,
    FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE,
    UNIQUE KEY `uniq_question_votes_question_user` (`question_id`, `user_id`),
    INDEX `idx_question_votes_question` (`question_id`),
    CHECK (`vote` IN (-1, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
