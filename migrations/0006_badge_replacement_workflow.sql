-- Link a replacement badge request to the badge it supersedes.
-- The partial unique index prevents multiple replacement requests for one original badge.
ALTER TABLE badge_requests ADD COLUMN replacement_of_request_id TEXT REFERENCES badge_requests(id);
ALTER TABLE badge_requests ADD COLUMN replacement_reason TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_replacement_once
  ON badge_requests(replacement_of_request_id)
  WHERE replacement_of_request_id IS NOT NULL;
