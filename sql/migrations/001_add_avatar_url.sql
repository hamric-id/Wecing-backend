SET @col_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'avatar_url'
);

SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE users ADD COLUMN avatar_url VARCHAR(512) DEFAULT NULL AFTER name',
  'SELECT ''avatar_url column already exists'''
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
