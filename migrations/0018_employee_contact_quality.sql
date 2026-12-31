-- Optional employee contact field used by registry completeness review.
-- Existing records remain unchanged; no phone values are fabricated.
ALTER TABLE employees ADD COLUMN phone_number TEXT;
CREATE INDEX IF NOT EXISTS idx_employees_phone_number ON employees(phone_number) WHERE phone_number IS NOT NULL;
