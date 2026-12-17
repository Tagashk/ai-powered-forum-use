-- Store each PDF's SHA-256 so duplicate uploads are found with an index lookup
-- instead of re-reading every stored file. Safe to run more than once.
-- Existing rows keep NULL and are hashed lazily on the owner's next upload.

SET @hash_exists := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'documents' AND column_name = 'content_sha256'
);
SET @hash_sql := IF(@hash_exists = 0,
  'ALTER TABLE documents ADD COLUMN content_sha256 CHAR(64) NULL AFTER byte_size',
  'SELECT ''documents.content_sha256 already exists'' AS info');
PREPARE migration_step FROM @hash_sql;
EXECUTE migration_step;
DEALLOCATE PREPARE migration_step;

SET @hash_index_exists := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'documents' AND index_name = 'idx_documents_user_hash'
);
SET @hash_index_sql := IF(@hash_index_exists = 0,
  'CREATE INDEX idx_documents_user_hash ON documents (user_id, content_sha256)',
  'SELECT ''idx_documents_user_hash already exists'' AS info');
PREPARE migration_step FROM @hash_index_sql;
EXECUTE migration_step;
DEALLOCATE PREPARE migration_step;
