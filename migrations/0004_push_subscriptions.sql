-- Browser push subscriptions are tied to a verified employee record.
-- Firebase Installation IDs are encrypted by the Worker before storage; hashes enforce uniqueness.
CREATE TABLE IF NOT EXISTS badge_push_subscriptions (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  fid_hash TEXT NOT NULL UNIQUE,
  fid_ciphertext TEXT NOT NULL,
  fid_iv TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_success_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_badge_push_employee_active
  ON badge_push_subscriptions(employee_id, active);

CREATE TABLE IF NOT EXISTS badge_push_logs (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('sent','failed','skipped')),
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_badge_push_logs_created
  ON badge_push_logs(created_at);
