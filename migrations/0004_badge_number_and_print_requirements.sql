-- Assign every badge request a stable, unique printed badge number.
ALTER TABLE badge_requests ADD COLUMN badge_number TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_requests_badge_number
ON badge_requests(badge_number);
UPDATE badge_requests
SET badge_number = 'BHI-' || COALESCE(strftime('%Y', submitted_at), '2026') || '-' || upper(substr(replace(id, '-', ''), 1, 12))
WHERE badge_number IS NULL;
