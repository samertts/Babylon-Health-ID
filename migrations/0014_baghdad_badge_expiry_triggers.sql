-- Align badge-expiry integrity guards with the application date in Asia/Baghdad (UTC+03:00).
-- This migration is additive and must be applied only to the isolated Preview candidate until
-- Production migration history has been reconciled and an approved backup/restore exists.

DROP TRIGGER IF EXISTS trg_badge_request_no_existing_active_badge;
DROP TRIGGER IF EXISTS trg_badge_approval_no_duplicate_active_badge;

CREATE TRIGGER trg_badge_request_no_existing_active_badge
BEFORE INSERT ON badge_requests
WHEN NEW.status = 'pending'
 AND EXISTS (
   SELECT 1 FROM badge_requests issued
   WHERE issued.employee_id = NEW.employee_id
     AND issued.status IN ('approved','printed')
     AND issued.badge_condition = 'active'
     AND issued.valid_until >= date('now','+3 hours')
 )
BEGIN
  SELECT RAISE(ABORT, 'employee_has_active_badge');
END;

CREATE TRIGGER trg_badge_approval_no_duplicate_active_badge
BEFORE UPDATE OF status ON badge_requests
WHEN NEW.status IN ('approved','printed')
 AND NEW.badge_condition = 'active'
 AND EXISTS (
   SELECT 1 FROM badge_requests issued
   WHERE issued.employee_id = NEW.employee_id
     AND issued.id <> NEW.id
     AND issued.status IN ('approved','printed')
     AND issued.badge_condition = 'active'
     AND issued.valid_until >= date('now','+3 hours')
 )
BEGIN
  SELECT RAISE(ABORT, 'employee_already_has_active_badge');
END;
