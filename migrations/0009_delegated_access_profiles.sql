-- Delegated operational profiles without weakening the legacy users.role constraint.
-- Every profile is explicitly assigned by a system administrator.
CREATE TABLE IF NOT EXISTS user_access_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profile TEXT NOT NULL CHECK(profile IN ('hr_manager','badge_reviewer','badge_printer')),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_user_access_profiles_profile
  ON user_access_profiles(profile);
