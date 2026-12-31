-- Enforce employee-number uniqueness without case sensitivity.
-- This intentionally fails closed if legacy data contains case-folded duplicates;
-- reconcile those records before applying rather than silently merging staff.
CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_number_casefold_unique
  ON employees(lower(replace(replace(replace(replace(trim(employee_number),' ',''),char(9),''),char(10),''),char(13),'')));
