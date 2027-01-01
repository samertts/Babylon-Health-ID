-- Dynamic RBAC scopes must reference an assigned permission, not only a
-- legacy per-user grant. Preserve all existing scope rows while removing the
-- obsolete composite FK to user_permissions so role-based scopes are valid.
CREATE TABLE user_permission_scopes_v2 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  org_unit_id TEXT NOT NULL REFERENCES org_units(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, permission_key, org_unit_id)
);
INSERT INTO user_permission_scopes_v2(id,user_id,permission_key,org_unit_id,granted_by,created_at)
SELECT id,user_id,permission_key,org_unit_id,granted_by,created_at
FROM user_permission_scopes;
DROP TABLE user_permission_scopes;
ALTER TABLE user_permission_scopes_v2 RENAME TO user_permission_scopes;
CREATE INDEX IF NOT EXISTS idx_user_permission_scopes_user_permission
  ON user_permission_scopes(user_id, permission_key);
CREATE INDEX IF NOT EXISTS idx_user_permission_scopes_org_unit
  ON user_permission_scopes(org_unit_id);
