from pathlib import Path
import unittest


class OrgUnitManagementContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_update_is_permission_checked_and_prevents_cycles(self):
        start = self.worker.index("const orgUnitRoute=path.match")
        end = self.worker.index("const deactivateOrg=path.match", start)
        route = self.worker[start:end]
        self.assertIn('hasPermission(env,user,"org.write")', route)
        self.assertIn("org_unit_cycle_not_allowed", route)
        self.assertIn("env.DB.batch([", route)
        self.assertIn("org_unit_updated", route)

    def test_deactivation_blocks_active_dependencies(self):
        start = self.worker.index("const deactivateOrg=path.match")
        end = self.worker.index('if(path==="/api/public/logo"', start)
        route = self.worker[start:end]
        self.assertIn('hasPermission(env,user,"org.write")', route)
        self.assertIn("active_child_units_exist", route)
        self.assertIn("active_employees_assigned", route)
        self.assertIn("org_unit_deactivated", route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
