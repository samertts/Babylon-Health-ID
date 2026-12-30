-- A replacement is final only after the replacement request is approved.
-- Rejected replacement requests release the unique slot so a corrected request may be submitted.
DROP INDEX IF EXISTS idx_badge_replacement_once;
CREATE UNIQUE INDEX idx_badge_replacement_once
  ON badge_requests(replacement_of_request_id)
  WHERE replacement_of_request_id IS NOT NULL AND status <> 'rejected';
