-- Supporting indexes for stable ordering and frequent admin-table joins.
CREATE INDEX IF NOT EXISTS idx_employees_full_name_id
  ON employees(full_name, id);

CREATE INDEX IF NOT EXISTS idx_employees_org_unit
  ON employees(org_unit_id);

CREATE INDEX IF NOT EXISTS idx_badge_requests_submitted_id
  ON badge_requests(submitted_at DESC, id);

CREATE INDEX IF NOT EXISTS idx_badge_requests_employee_submitted
  ON badge_requests(employee_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_badge_designs_created_id
  ON badge_designs(created_at DESC, id);

CREATE INDEX IF NOT EXISTS idx_hr_users_display
  ON users(display_name, id)
  WHERE role='hr_manager';

CREATE INDEX IF NOT EXISTS idx_audit_created_id
  ON audit_logs(created_at DESC, id);
