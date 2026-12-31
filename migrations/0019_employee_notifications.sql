CREATE TABLE IF NOT EXISTS employee_notifications (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('badge.approved','badge.rejected','badge.ready_for_pickup')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  related_request_id TEXT REFERENCES badge_requests(id) ON DELETE SET NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_employee_notifications_employee_created
  ON employee_notifications(employee_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_employee_notifications_unread
  ON employee_notifications(employee_id, read_at, created_at DESC);
