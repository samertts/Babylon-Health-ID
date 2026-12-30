-- Employee contact and badge identity/condition fields.
-- Production already has these fields from the earlier release migration; the migration
-- is recorded as applied there after schema verification. New environments apply it here.
ALTER TABLE employees ADD COLUMN phone_number TEXT;
ALTER TABLE badge_requests ADD COLUMN badge_number TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_requests_number
  ON badge_requests(badge_number) WHERE badge_number IS NOT NULL;
ALTER TABLE badge_requests ADD COLUMN valid_until TEXT NOT NULL DEFAULT '2027-12-31';
ALTER TABLE badge_requests ADD COLUMN badge_condition TEXT NOT NULL DEFAULT 'active'
  CHECK(badge_condition IN ('active','damaged','lost','replaced'));
ALTER TABLE badge_requests ADD COLUMN condition_note TEXT;
ALTER TABLE badge_requests ADD COLUMN condition_updated_at TEXT;
CREATE INDEX IF NOT EXISTS idx_badge_condition ON badge_requests(badge_condition);
