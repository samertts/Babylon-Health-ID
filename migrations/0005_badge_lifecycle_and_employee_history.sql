-- Badge lifecycle and effective-dated employee assignment history.
ALTER TABLE badge_requests ADD COLUMN lifecycle_state TEXT NOT NULL DEFAULT 'active'
  CHECK(lifecycle_state IN ('active','suspended','revoked','lost','damaged'));

CREATE INDEX IF NOT EXISTS idx_badge_requests_lifecycle
ON badge_requests(lifecycle_state,status,expires_on);

CREATE TABLE IF NOT EXISTS employee_org_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  old_org_unit_id TEXT REFERENCES org_units(id),
  new_org_unit_id TEXT REFERENCES org_units(id),
  change_kind TEXT NOT NULL CHECK(change_kind IN ('assignment','deactivation','reactivation')),
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  changed_by TEXT REFERENCES users(id),
  source TEXT NOT NULL DEFAULT 'system'
);
CREATE INDEX IF NOT EXISTS idx_employee_org_history_employee_date
ON employee_org_history(employee_id,changed_at);

CREATE TRIGGER IF NOT EXISTS trg_employee_org_history_insert
AFTER INSERT ON employees
WHEN NEW.org_unit_id IS NOT NULL
BEGIN
  INSERT INTO employee_org_history(id,employee_id,old_org_unit_id,new_org_unit_id,change_kind)
  VALUES(lower(hex(randomblob(16))),NEW.id,NULL,NEW.org_unit_id,'assignment');
END;

CREATE TRIGGER IF NOT EXISTS trg_employee_org_history_update
AFTER UPDATE OF org_unit_id,active ON employees
WHEN OLD.org_unit_id IS NOT NEW.org_unit_id OR OLD.active IS NOT NEW.active
BEGIN
  INSERT INTO employee_org_history(id,employee_id,old_org_unit_id,new_org_unit_id,change_kind)
  VALUES(lower(hex(randomblob(16))),NEW.id,OLD.org_unit_id,NEW.org_unit_id,
    CASE WHEN OLD.active=1 AND NEW.active=0 THEN 'deactivation'
         WHEN OLD.active=0 AND NEW.active=1 THEN 'reactivation'
         ELSE 'assignment' END);
END;

-- Employees who are already inactive must not retain an active badge lifecycle.
UPDATE badge_requests
SET lifecycle_state='suspended'
WHERE employee_id IN (SELECT id FROM employees WHERE active=0)
  AND lifecycle_state='active';
