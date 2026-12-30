-- Enforce one outstanding badge request per employee and prevent duplicate active badges.
-- Preflight before applying: resolve any duplicate pending requests or multiple active issued badges.
CREATE UNIQUE INDEX IF NOT EXISTS idx_badge_one_pending_per_employee
  ON badge_requests(employee_id)
  WHERE status = 'pending';

CREATE TRIGGER IF NOT EXISTS trg_badge_request_no_existing_active_badge
BEFORE INSERT ON badge_requests
WHEN NEW.status = 'pending'
 AND EXISTS (
   SELECT 1 FROM badge_requests issued
   WHERE issued.employee_id = NEW.employee_id
     AND issued.status IN ('approved','printed')
     AND issued.badge_condition = 'active'
     AND issued.valid_until >= date('now')
 )
BEGIN
  SELECT RAISE(ABORT, 'employee_has_active_badge');
END;

CREATE TRIGGER IF NOT EXISTS trg_badge_approval_no_duplicate_active_badge
BEFORE UPDATE OF status ON badge_requests
WHEN NEW.status IN ('approved','printed')
 AND NEW.badge_condition = 'active'
 AND EXISTS (
   SELECT 1 FROM badge_requests issued
   WHERE issued.employee_id = NEW.employee_id
     AND issued.id <> NEW.id
     AND issued.status IN ('approved','printed')
     AND issued.badge_condition = 'active'
     AND issued.valid_until >= date('now')
 )
BEGIN
  SELECT RAISE(ABORT, 'employee_already_has_active_badge');
END;
