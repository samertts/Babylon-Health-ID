-- Reconcile the delegated badge-operator profile on Preview databases whose
-- migration history already contains an earlier, independently named 0015.
-- The DDL is intentionally idempotent so fresh installs and upgraded previews
-- converge on the same schema without modifying existing user records.
CREATE INDEX IF NOT EXISTS idx_badge_push_key_version
  ON badge_push_subscriptions(token_key_version, active);

CREATE TABLE IF NOT EXISTS user_role_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profile_key TEXT NOT NULL CHECK(profile_key IN ('badge_operator')),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_user_role_profiles_key ON user_role_profiles(profile_key);

CREATE TRIGGER IF NOT EXISTS trg_user_role_profiles_insert_guard
BEFORE INSERT ON user_role_profiles
WHEN (SELECT role FROM users WHERE id=NEW.user_id) IS NOT 'hr_manager'
BEGIN
  SELECT RAISE(ABORT, 'delegated_profile_requires_hr_manager_storage_role');
END;
