-- Upgrade existing push subscriptions from Firebase Installation IDs to FCM registration tokens.
-- Existing FIDs are not valid FCM send targets; disable them and require devices to register again.
ALTER TABLE badge_push_subscriptions RENAME COLUMN fid_hash TO token_hash;
ALTER TABLE badge_push_subscriptions RENAME COLUMN fid_ciphertext TO token_ciphertext;
ALTER TABLE badge_push_subscriptions RENAME COLUMN fid_iv TO token_iv;

UPDATE badge_push_subscriptions SET active=0;

DROP INDEX IF EXISTS idx_badge_push_fid;
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_push_token ON badge_push_subscriptions(token_hash);
CREATE INDEX IF NOT EXISTS idx_badge_push_employee_active
  ON badge_push_subscriptions(employee_id, active);
