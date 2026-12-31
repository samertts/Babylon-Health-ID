-- Version the encryption key used for stored FCM registration tokens.
-- Existing rows remain tagged as legacy and continue using PUSH_TOKEN_ENCRYPTION_KEY.
ALTER TABLE badge_push_subscriptions
  ADD COLUMN token_key_version TEXT NOT NULL DEFAULT 'legacy';
