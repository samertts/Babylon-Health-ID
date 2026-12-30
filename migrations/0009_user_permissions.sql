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

-- Preserve the existing HR manager experience when moving from role checks
-- to explicit grants. The system administrator remains the grant owner.
INSERT INTO user_permissions(user_id, permission_key, granted_by)
SELECT u.id, p.permission_key, admin.id
FROM users u
JOIN users admin ON admin.role = 'system_admin'
CROSS JOIN (
  SELECT 'employees.read' AS permission_key
  UNION ALL SELECT 'employees.write'
  UNION ALL SELECT 'requests.read'
  UNION ALL SELECT 'requests.review'
  UNION ALL SELECT 'requests.print'
  UNION ALL SELECT 'badges.condition'
  UNION ALL SELECT 'org.read'
) p
WHERE u.role = 'hr_manager'
ON CONFLICT(user_id, permission_key) DO NOTHING;
