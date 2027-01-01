-- Link a new request to the expired badge it renews without changing the old record.
ALTER TABLE badge_requests ADD COLUMN renewal_of_request_id TEXT REFERENCES badge_requests(id);
CREATE INDEX IF NOT EXISTS idx_badge_requests_renewal_of
  ON badge_requests(renewal_of_request_id);
