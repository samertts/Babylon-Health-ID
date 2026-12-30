-- Track the operational condition of issued badges independently from request workflow.
ALTER TABLE badge_requests ADD COLUMN badge_condition TEXT NOT NULL DEFAULT 'active'
  CHECK(badge_condition IN ('active','damaged','lost','replaced'));
ALTER TABLE badge_requests ADD COLUMN condition_note TEXT;
ALTER TABLE badge_requests ADD COLUMN condition_updated_at TEXT;
CREATE INDEX IF NOT EXISTS idx_badge_condition ON badge_requests(badge_condition);
