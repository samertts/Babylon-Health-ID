from pathlib import Path
import unittest


class OrgUnitManagementContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_update_is_admin_only_and_prevents_cycles(self):
        start = self.worker.index("const orgUnitEdit=path.match")
        end = self.worker.index('const orgUnitStatus=path.match', start)
        route = self.worker[start:end]
        self.assertIn('requireRole(user,["system_admin"])', route)
        self.assertIn("org_unit_cycle_detected", route)
        self.assertIn("env.DB.batch([", route)
        self.assertIn("org_unit_updated", route)

    def test_deactivation_blocks_active_dependencies(self):
        start = self.worker.index("const orgUnitStatus=path.match")
        end = self.worker.index('if(path==="/api/public/logo"', start)
        route = self.worker[start:end]
        self.assertIn("org_unit_has_active_dependencies", route)
        self.assertIn("org_unit_deactivated", route)
        self.assertIn("org_unit_reactivated", route)
        self.assertIn('requireRole(user,["system_admin"])', route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
