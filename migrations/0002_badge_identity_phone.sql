-- Employee contact and badge identity fields. Existing rows remain NULL until reviewed and completed.
ALTER TABLE employees ADD COLUMN phone_number TEXT;
ALTER TABLE badge_requests ADD COLUMN badge_number TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_requests_number ON badge_requests(badge_number) WHERE badge_number IS NOT NULL;
ALTER TABLE badge_requests ADD COLUMN valid_until TEXT NOT NULL DEFAULT '2027-12-31';
