-- Preserve every organizational assignment change for employee records.
CREATE TABLE IF NOT EXISTS employee_org_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  from_org_unit_id TEXT REFERENCES org_units(id),
  to_org_unit_id TEXT REFERENCES org_units(id),
  reason TEXT NOT NULL,
  changed_by TEXT REFERENCES users(id),
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_employee_org_history_employee_changed
ON employee_org_history(employee_id, changed_at);
