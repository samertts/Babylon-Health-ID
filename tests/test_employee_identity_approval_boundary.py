from pathlib import Path
import unittest


class EmployeeIdentityApprovalBoundaryTests(unittest.TestCase):
    def test_normal_hr_edit_cannot_change_employee_number_or_national_id(self):
        source = (Path(__file__).resolve().parents[1] / "src/index.js").read_text(encoding="utf-8")
        start = source.index("const employeeEdit=path.match")
        end = source.index("const employeeStatus=path.match", start)
        route = source[start:end]
        self.assertIn("SELECT id,org_unit_id,employee_number,national_id_hash FROM employees", route)
        self.assertIn("employeeNo!==current.employee_number", route)
        self.assertIn("nationalHash!==current.national_id_hash", route)
        self.assertIn("identity_change_requires_verified_approval", route)
        self.assertIn("employee_unit_change_requires_move_endpoint", route)

    def test_identity_change_has_separate_request_and_admin_decision_routes(self):
        source = (Path(__file__).resolve().parents[1] / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("/identity-change-requests", source)
        self.assertIn('user.role!=="system_admin"', source)
        self.assertIn("employee_identity_changed_concurrently_or_request_already_reviewed", source)
        self.assertIn("national_id_stored_as_hmac:true", source)
        self.assertIn("verification_method", source)
        self.assertIn("evidence_reference", source)

    def test_request_requires_scoped_hr_permission_and_reasoned_evidence(self):
        source = (Path(__file__).resolve().parents[1] / "src/index.js").read_text(encoding="utf-8")
        start = source.index("const identityChangeCreate=path.match")
        end = source.index('if(path==="/api/admin/identity-change-requests"&&method==="GET")', start)
        route = source[start:end]
        self.assertIn('hasScopedPermission(env,user,"employees.write",employee.org_unit_id)', route)
        self.assertIn("reason.length<10", route)
        self.assertIn("evidenceReference.length<3", route)
        self.assertIn("proposedNationalHash", route)

    def test_admin_ui_exposes_request_creation_and_review(self):
        root = Path(__file__).resolve().parents[1]
        app = (root / "public/app.js").read_text(encoding="utf-8")
        html = (root / "public/index.html").read_text(encoding="utf-8")
        self.assertIn("data-identity-change", app)
        self.assertIn("/api/admin/identity-change-requests", app)
        self.assertIn("data-identity-approve", app)
        self.assertIn("identityChangeRequestsSection", html)
        self.assertIn("identityChangeRequestRows", html)

    def test_migration_stores_only_hmac_and_requires_auditable_evidence(self):
        migration = (Path(__file__).resolve().parents[1] / "migrations/0018_employee_identity_change_requests.sql").read_text(encoding="utf-8")
        self.assertIn("proposed_national_id_hash", migration)
        self.assertNotIn("proposed_national_id TEXT", migration)
        self.assertIn("verification_method", migration)
        self.assertIn("evidence_reference", migration)
        self.assertIn("status IN ('pending','approved','rejected','cancelled')", migration)


if __name__ == "__main__":
    unittest.main(verbosity=2)
