from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class EmployeeLifecycleTimelineTests(unittest.TestCase):
    def test_employee_history_combines_assignment_history_and_audit_events(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        start = source.index("const employeeHistory=path.match")
        end = source.index('if(path==="/api/hr/employees/bulk"', start)
        route = source[start:end]
        self.assertIn("employee_unit_history", route)
        self.assertIn("FROM audit_logs", route)
        self.assertIn("badge_requests WHERE employee_id=?", route)
        self.assertIn("employee_deactivated", route)
        self.assertIn("employee_reactivated", route)
        self.assertIn("badge_printed", route)
        self.assertIn("history.sort(", route)

    def test_employee_edit_and_status_change_require_a_reason(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("reason.length<3||reason.length>500", source)
        self.assertIn("active_state_and_reason_required", source)
        self.assertIn("employee_updated", source)
        self.assertIn("employee_deactivated", source)

    def test_ui_collects_reasons_and_renders_unified_timeline(self):
        app = (ROOT / "public/app.js").read_text(encoding="utf-8")
        html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        self.assertIn('title:"سبب تعديل بيانات الموظف"', app)
        self.assertIn('title:b.dataset.active==="0"?"سبب إيقاف الخدمة":"سبب إعادة التفعيل"', app)
        self.assertIn("x.event_type", app)
        self.assertIn("x.occurred_at", app)
        self.assertIn("السجل التاريخي الموحد للموظف", html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
