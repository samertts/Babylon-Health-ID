from pathlib import Path
import unittest


class OrgUnitBulkImportContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_import_is_admin_only_and_limited_to_ten(self):
        start = self.worker.index('if(path==="/api/admin/org-units/bulk"')
        end = self.worker.index('if(path==="/api/admin/org-units"&&method==="POST")', start)
        route = self.worker[start:end]
        self.assertIn('requireRole(user,["system_admin"])', route)
        self.assertIn('data.org_units.length>10', route)
        self.assertIn('env.DB.batch(statements)', route)

    def test_hierarchy_and_atomic_audit_are_validated(self):
        start = self.worker.index('if(path==="/api/admin/org-units/bulk"')
        end = self.worker.index('if(path==="/api/admin/org-units"&&method==="POST")', start)
        route = self.worker[start:end]
        self.assertIn('invalid_parent_unit_type', route)
        self.assertIn('parent_unit_not_found_or_must_precede_child', route)
        self.assertIn('source:"bulk_import"', route)
        self.assertIn('bulk_org_unit_conflict_no_rows_committed', route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
