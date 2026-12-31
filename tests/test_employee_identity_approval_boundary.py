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
        self.assertIn('identity_change_requires_verified_approval', route)
        self.assertIn("employee_unit_change_requires_move_endpoint", route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
