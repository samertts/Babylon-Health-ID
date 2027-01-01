from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
APP = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
HTML = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
MIGRATION = (ROOT / "migrations" / "0020_identity_capture_and_photo_review.sql").read_text(encoding="utf-8")


def test_system_admin_controls_national_id_capture_requirement():
    assert 'path==="/api/admin/settings/national-id-capture"' in WORKER
    assert 'user.role!=="system_admin"' in WORKER
    assert "national_id_capture_required" in MIGRATION
    assert 'path==="/api/public/identity-settings"' in WORKER
    assert "nationalIdCaptureRequired" in APP
    assert 'id="nationalIdCaptureEnabled"' in HTML


def test_national_id_matching_remains_required_when_camera_capture_is_disabled():
    assert 'if(!full_name||!national_id)' in APP
    assert 'if(nationalIdCaptureRequired&&!idCaptured)' in APP


def test_employee_must_approve_processed_portrait_before_request_submission():
    assert 'if(!portraitApproved)' in APP
    assert 'id="approvePortrait"' in HTML
    assert 'id="rejectPortrait"' in HTML
    assert "targetRatio=4/5" in APP
    assert "targetWidth=640,targetHeight=800" in APP


def test_notification_click_opens_employee_badge_status():
    assert 'path==="/api/employee/badge-status"' in WORKER
    assert "openEmployeeNotification(item)" in APP
    assert "data-notification-open=" in APP
    assert 'id="employeeBadgeStatusPanel"' in HTML


def test_ocr_worker_is_reused_and_configured_for_card_text():
    assert "if(ocrWorkerPromise)return ocrWorkerPromise" in APP
    assert 'tessedit_pageseg_mode:"6"' in APP
    assert 'setTimeout(scan,1800)' in APP
