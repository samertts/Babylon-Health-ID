-- Explicit organizational scope for delegated permissions.
-- No legacy/global grants are backfilled: non-admin access remains denied
-- until a system administrator assigns a concrete organizational subtree.
CREATE TABLE IF NOT EXISTS user_permission_scopes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL,
  org_unit_id TEXT NOT NULL REFERENCES org_units(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, permission_key, org_unit_id),
  FOREIGN KEY(user_id, permission_key)
    REFERENCES user_permissions(user_id, permission_key) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_permission_scopes_user_permission
  ON user_permission_scopes(user_id, permission_key);
CREATE INDEX IF NOT EXISTS idx_user_permission_scopes_org_unit
  ON user_permission_scopes(org_unit_id);
