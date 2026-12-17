-- Reputation ledger and achievement badges.
-- Unique event_key makes event retries safe; is_active allows vote/acceptance reversals.

CREATE TABLE IF NOT EXISTS reputation_events (
  event_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_key VARCHAR(191) NOT NULL,
  user_id INT NOT NULL,
  actor_id INT NULL,
  source_type VARCHAR(32) NOT NULL,
  source_id BIGINT UNSIGNED NOT NULL,
  points SMALLINT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_reputation_event_key (event_key),
  INDEX idx_reputation_user_active (user_id, is_active, points),
  INDEX idx_reputation_source (source_type, source_id),
  CONSTRAINT fk_reputation_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_reputation_actor FOREIGN KEY (actor_id)
    REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS achievement_definitions (
  code VARCHAR(48) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NOT NULL,
  metric VARCHAR(32) NOT NULL,
  threshold INT UNSIGNED NOT NULL,
  INDEX idx_achievement_metric_threshold (metric, threshold)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id INT NOT NULL,
  achievement_code VARCHAR(48) NOT NULL,
  awarded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, achievement_code),
  CONSTRAINT fk_user_achievements_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_user_achievements_definition FOREIGN KEY (achievement_code)
    REFERENCES achievement_definitions(code) ON DELETE CASCADE,
  INDEX idx_user_achievements_awarded (awarded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO achievement_definitions (code, name, description, metric, threshold) VALUES
  ('accepted_1', 'First Accepted', 'Earn your first accepted answer.', 'accepted_answers', 1),
  ('accepted_10', 'Trusted Expert', 'Earn ten accepted answers.', 'accepted_answers', 10),
  ('helpful_10', 'Helpful Voice', 'Receive ten positive contribution votes.', 'helpful_votes', 10),
  ('reputation_100', 'Community Standout', 'Reach 100 reputation points.', 'reputation', 100)
ON DUPLICATE KEY UPDATE
  name = VALUES(name), description = VALUES(description),
  metric = VALUES(metric), threshold = VALUES(threshold);

INSERT INTO reputation_events
  (event_key, user_id, actor_id, source_type, source_id, points, is_active)
SELECT CONCAT('accepted_answer:', a.answer_id), a.user_id, a.accepted_by,
       'accepted_answer', a.answer_id, 15,
       CASE WHEN a.accepted_by IS NULL OR a.accepted_by <> a.user_id THEN 1 ELSE 0 END
FROM answers a
WHERE a.is_accepted = 1
ON DUPLICATE KEY UPDATE event_key = VALUES(event_key);

INSERT INTO reputation_events
  (event_key, user_id, actor_id, source_type, source_id, points, is_active)
SELECT CONCAT('answer_vote:', v.answer_id, ':', v.user_id), a.user_id, v.user_id,
       'answer_vote', v.answer_id, 5,
       CASE WHEN a.user_id <> v.user_id THEN 1 ELSE 0 END
FROM answer_votes v
JOIN answers a ON a.answer_id = v.answer_id
WHERE v.vote = 1
ON DUPLICATE KEY UPDATE event_key = VALUES(event_key);

INSERT INTO reputation_events
  (event_key, user_id, actor_id, source_type, source_id, points, is_active)
SELECT CONCAT('question_vote:', v.question_id, ':', v.user_id), q.user_id, v.user_id,
       'question_vote', v.question_id, 2,
       CASE WHEN q.user_id <> v.user_id THEN 1 ELSE 0 END
FROM question_votes v
JOIN questions q ON q.question_id = v.question_id
WHERE v.vote = 1
ON DUPLICATE KEY UPDATE event_key = VALUES(event_key);

INSERT IGNORE INTO user_achievements (user_id, achievement_code)
SELECT totals.user_id, d.code
FROM (
  SELECT re.user_id, SUM(re.points) AS reputation,
         SUM(re.source_type = 'accepted_answer') AS accepted_answers,
         SUM(re.source_type IN ('answer_vote', 'question_vote')) AS helpful_votes
  FROM reputation_events re
  LEFT JOIN questions qq ON re.source_type = 'question_vote' AND qq.question_id = re.source_id
  LEFT JOIN question_votes qv ON qv.question_id = qq.question_id AND qv.user_id = re.actor_id AND qv.vote = 1
  LEFT JOIN answers a ON re.source_type IN ('answer_vote', 'accepted_answer') AND a.answer_id = re.source_id
  LEFT JOIN questions aq ON aq.question_id = a.question_id
  LEFT JOIN answer_votes av ON av.answer_id = a.answer_id AND av.user_id = re.actor_id AND av.vote = 1
  WHERE re.is_active = 1 AND (
    (re.source_type = 'question_vote' AND qq.moderation_status = 'visible' AND qv.user_id IS NOT NULL)
    OR (a.moderation_status = 'visible' AND aq.moderation_status = 'visible' AND (
      (re.source_type = 'accepted_answer' AND a.is_accepted = 1)
      OR (re.source_type = 'answer_vote' AND av.user_id IS NOT NULL)
    ))
  )
  GROUP BY re.user_id
) totals
CROSS JOIN achievement_definitions d
WHERE CASE d.metric
  WHEN 'reputation' THEN totals.reputation
  WHEN 'accepted_answers' THEN totals.accepted_answers
  WHEN 'helpful_votes' THEN totals.helpful_votes
  ELSE 0
END >= d.threshold;
