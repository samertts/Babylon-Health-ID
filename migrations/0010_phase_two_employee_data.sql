-- Phase 2: auditable employee and organizational-unit imports plus assignment history.
-- National IDs are never stored in import payloads; only the keyed HMAC is retained.

ALTER TABLE employees ADD COLUMN source_type TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE employees ADD COLUMN source_import_id TEXT;
ALTER TABLE employees ADD COLUMN source_row_number INTEGER;

ALTER TABLE org_units ADD COLUMN source_type TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE org_units ADD COLUMN source_import_id TEXT;
ALTER TABLE org_units ADD COLUMN source_row_number INTEGER;

CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  import_type TEXT NOT NULL CHECK(import_type IN ('employees','org_units')),
  status TEXT NOT NULL DEFAULT 'preparing' CHECK(status IN ('preparing','staged','approved','cancelled')),
  source_filename TEXT NOT NULL,
  total_rows INTEGER NOT NULL CHECK(total_rows BETWEEN 1 AND 1000),
  error_count INTEGER NOT NULL DEFAULT 0 CHECK(error_count >= 0),
  warning_count INTEGER NOT NULL DEFAULT 0 CHECK(warning_count >= 0),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  cancelled_by TEXT REFERENCES users(id),
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_employees_number_lower ON employees(lower(employee_number));
CREATE INDEX IF NOT EXISTS idx_import_batches_status_created ON import_batches(status,created_at);
CREATE INDEX IF NOT EXISTS idx_import_batches_creator ON import_batches(created_by,created_at);

CREATE TABLE IF NOT EXISTS import_batch_rows (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL CHECK(row_number >= 2),
  payload_json TEXT NOT NULL,
  errors_json TEXT NOT NULL DEFAULT '[]',
  warnings_json TEXT NOT NULL DEFAULT '[]',
  UNIQUE(batch_id,row_number)
);
CREATE TRIGGER IF NOT EXISTS trg_import_batch_rows_preparing
BEFORE INSERT ON import_batch_rows
WHEN NOT EXISTS (
  SELECT 1 FROM import_batches WHERE id=NEW.batch_id AND status='preparing'
)
BEGIN
  SELECT RAISE(ABORT,'import_batch_not_preparing');
END;
CREATE INDEX IF NOT EXISTS idx_import_batch_rows_batch ON import_batch_rows(batch_id,row_number);
-- Expression indexes support idempotent, low-CPU chunk validation on Workers Free.
CREATE INDEX IF NOT EXISTS idx_import_rows_employee_number ON import_batch_rows(batch_id,json_extract(payload_json,'$.employee_number_key'));
CREATE INDEX IF NOT EXISTS idx_import_rows_national_hash ON import_batch_rows(batch_id,json_extract(payload_json,'$.national_id_hash'));
CREATE INDEX IF NOT EXISTS idx_import_rows_normalized_name ON import_batch_rows(batch_id,json_extract(payload_json,'$.normalized_name'));
CREATE INDEX IF NOT EXISTS idx_import_rows_org_ref ON import_batch_rows(batch_id,json_extract(payload_json,'$.ref'));
CREATE INDEX IF NOT EXISTS idx_import_rows_org_sibling ON import_batch_rows(batch_id,json_extract(payload_json,'$.kind'),json_extract(payload_json,'$.parent_id'),json_extract(payload_json,'$.name_key'));

CREATE TABLE IF NOT EXISTS employee_unit_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  org_unit_id TEXT REFERENCES org_units(id),
  valid_from TEXT NOT NULL,
  valid_to TEXT,
  reason TEXT NOT NULL DEFAULT '',
  source_import_id TEXT,
  changed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_employee_unit_history_employee ON employee_unit_history(employee_id,valid_from);
CREATE INDEX IF NOT EXISTS idx_employee_unit_history_current ON employee_unit_history(employee_id) WHERE valid_to IS NULL;

INSERT INTO employee_unit_history(id,employee_id,org_unit_id,valid_from,reason,changed_by)
SELECT lower(hex(randomblob(16))),id,org_unit_id,created_at,'ترحيل أولي من السجل الحالي',NULL
FROM employees;
