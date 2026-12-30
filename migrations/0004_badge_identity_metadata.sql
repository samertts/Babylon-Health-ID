-- Stable badge identity and explicit validity metadata.
ALTER TABLE badge_requests ADD COLUMN badge_number TEXT;
ALTER TABLE badge_requests ADD COLUMN expires_on TEXT;

UPDATE badge_requests
SET badge_number='BHID-'||upper(substr(replace(id,'-',''),1,10)),
    expires_on='2027-12-31'
WHERE badge_number IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_requests_badge_number
ON badge_requests(badge_number)
WHERE badge_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_badge_requests_expiry
ON badge_requests(expires_on,status);
