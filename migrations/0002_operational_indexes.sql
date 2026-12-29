-- Operational indexes for scheduled cleanup and common administrative queries.
CREATE INDEX IF NOT EXISTS idx_login_attempts_window ON login_attempts(window_started);
CREATE INDEX IF NOT EXISTS idx_audit_actor_created ON audit_logs(actor_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_badge_requests_employee_status ON badge_requests(employee_id, status, submitted_at);
