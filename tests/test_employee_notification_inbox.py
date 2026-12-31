from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
APP = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
HTML = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
MIGRATION = (ROOT / "migrations" / "0019_employee_notifications.sql").read_text(encoding="utf-8")


def test_employee_notification_table_is_indexed_and_deduplicated():
    assert "employee_notifications" in MIGRATION
    assert "dedupe_key TEXT NOT NULL UNIQUE" in MIGRATION
    assert "idx_employee_notifications_employee_created" in MIGRATION
    assert "idx_employee_notifications_unread" in MIGRATION


def test_review_and_print_transitions_create_internal_notifications_atomically():
    assert "'badge.approved'" in WORKER
    assert "'badge.rejected'" in WORKER
    assert "'badge.ready_for_pickup'" in WORKER
    assert "INSERT OR IGNORE INTO employee_notifications" in WORKER
    assert "badge.approved:" in WORKER
    assert "badge.ready_for_pickup:" in WORKER


def test_employee_inbox_is_scoped_to_short_lived_verification_token():
    assert 'path==="/api/employee/notifications"' in WORKER
    assert 'path==="/api/employee/notifications/read"' in WORKER
    assert 'X-Employee-Verification' in WORKER
    assert "WHERE id=? AND employee_id=?" in WORKER


def test_employee_can_open_inbox_after_existing_request_or_badge():
    assert 'id="employeeNotificationPanel"' in HTML
    assert 'id="newBadgeRequestForm"' in HTML
    assert 'await loadEmployeeNotifications();' in APP
    assert 'workflow.pending_request' in APP
    assert 'workflow.active_badge' in APP
