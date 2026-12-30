from pathlib import Path
import unittest


class AdminApiPhaseContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_bulk_employee_api_is_bounded_and_atomic(self):
        route = self.worker[self.worker.index('if(path==="/api/hr/employees/bulk"'):self.worker.index('const employeeHistory=path.match')]
        self.assertIn('data.employees.length>10', route)
        self.assertIn('env.DB.batch(statements)', route)
        self.assertIn('source:"bulk_import"', route)
        self.assertIn('requireRole(user,["system_admin","hr_manager"])', route)

    def test_admin_settings_update_is_validated_audited_and_atomic(self):
        start = self.worker.index('if(path==="/api/admin/settings"&&method==="PUT")')
        end = self.worker.index('if(path==="/api/org-units"&&method==="GET")', start)
        route = self.worker[start:end]
        self.assertIn('env.DB.batch([', route)
        self.assertIn('setting_updated', route)
        self.assertIn('requireRole(user,["system_admin"])', route)
        self.assertIn('invalid_setting', route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
