-- Revoke an issued badge without deleting the request, portrait, or audit trail.
ALTER TABLE badge_requests ADD COLUMN revoked_at TEXT;
ALTER TABLE badge_requests ADD COLUMN revoked_by TEXT REFERENCES users(id);
ALTER TABLE badge_requests ADD COLUMN revocation_reason TEXT;
CREATE INDEX IF NOT EXISTS idx_badge_requests_revoked_at
  ON badge_requests(revoked_at);
