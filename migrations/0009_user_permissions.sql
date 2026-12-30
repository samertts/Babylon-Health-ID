-- Granular, revocable permissions delegated by the system administrator.
-- The system_admin role remains the immutable superuser; delegated accounts
-- can only receive permissions from this catalogue.
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, permission_key)
);
CREATE INDEX IF NOT EXISTS idx_user_permissions_key ON user_permissions(permission_key);
