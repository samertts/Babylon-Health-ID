-- Indexes supporting the employee directory's bounded keyset pagination.
-- Keep the sort key and tie-breaker aligned with the API cursor contract.
CREATE INDEX IF NOT EXISTS idx_employees_directory_name_id
  ON employees(full_name COLLATE NOCASE, id);

CREATE INDEX IF NOT EXISTS idx_employees_directory_unit_status_name
  ON employees(org_unit_id, active, full_name COLLATE NOCASE, id);

CREATE INDEX IF NOT EXISTS idx_employees_directory_status_name
  ON employees(active, full_name COLLATE NOCASE, id);
