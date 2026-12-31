-- Version encrypted FCM registration tokens so key rotation is backwards compatible.
-- Existing ciphertext was encrypted with PUSH_TOKEN_ENCRYPTION_KEY; label it v1.
ALTER TABLE badge_push_subscriptions
  ADD COLUMN token_key_version TEXT NOT NULL DEFAULT 'v1'
  CHECK(token_key_version IN ('v1','v2'));

CREATE INDEX IF NOT EXISTS idx_badge_push_key_version
  ON badge_push_subscriptions(token_key_version, active);
