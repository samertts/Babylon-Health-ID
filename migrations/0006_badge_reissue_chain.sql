-- Explicit replacement chain for lost, damaged or suspended badges.
ALTER TABLE badge_requests ADD COLUMN replaces_request_id TEXT REFERENCES badge_requests(id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_requests_single_replacement
ON badge_requests(replaces_request_id)
WHERE replaces_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_badge_requests_replacement
ON badge_requests(replaces_request_id,submitted_at);
