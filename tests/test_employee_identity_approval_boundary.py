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


if __name__ == "__main__":
    unittest.main(verbosity=2)
