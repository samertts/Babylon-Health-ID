-- Verified employee identity change requests. Raw national IDs are never stored here.
CREATE TABLE IF NOT EXISTS employee_identity_change_requests (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  org_unit_id TEXT REFERENCES org_units(id),
  requested_by TEXT NOT NULL REFERENCES users(id),
  current_employee_number TEXT NOT NULL,
  current_national_id_hash TEXT,
  proposed_employee_number TEXT,
  proposed_national_id_hash TEXT,
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 10 AND 500),
  verification_method TEXT NOT NULL CHECK(verification_method IN ('in_person_document_review','official_hr_record')),
  evidence_reference TEXT NOT NULL CHECK(length(trim(evidence_reference)) BETWEEN 3 AND 120),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
  reviewed_by TEXT REFERENCES users(id),
  review_reason TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(proposed_employee_number IS NOT NULL OR proposed_national_id_hash IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_employee_identity_change_status_created
  ON employee_identity_change_requests(status,created_at);
CREATE INDEX IF NOT EXISTS idx_employee_identity_change_employee_status
  ON employee_identity_change_requests(employee_id,status);
