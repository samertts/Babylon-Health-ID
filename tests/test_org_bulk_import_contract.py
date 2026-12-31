import unittest
from pathlib import Path


class OrganizationalBulkImportContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_bulk_route_is_system_admin_only_and_bounded(self):
        start = self.worker.index('if(path==="/api/admin/org-units/bulk"&&method==="POST")')
        end = self.worker.index('const orgUnitRoute=path.match', start)
        route = self.worker[start:end]
        self.assertIn('user.role!=="system_admin"', route)
        self.assertIn('data.org_units.length>10', route)
        self.assertIn('bodyJson(req,128*1024)', route)

    def test_bulk_route_validates_hierarchy_and_parent_order(self):
        start = self.worker.index('if(path==="/api/admin/org-units/bulk"&&method==="POST")')
        end = self.worker.index('const orgUnitRoute=path.match', start)
        route = self.worker[start:end]
        for expected in (
            'sector_cannot_have_parent',
            'parent_required_for_this_unit_type',
            'parent_unit_not_found_or_not_preceding',
            'invalid_parent_unit_type',
            'duplicate_org_unit_id',
        ):
            self.assertIn(expected, route)

    def test_bulk_insert_and_audit_are_in_one_bounded_batch(self):
        start = self.worker.index('if(path==="/api/admin/org-units/bulk"&&method==="POST")')
        end = self.worker.index('const orgUnitRoute=path.match', start)
        route = self.worker[start:end]
        self.assertIn('INSERT INTO org_units', route)
        self.assertIn('INSERT INTO audit_logs', route)
        self.assertIn('await env.DB.batch(statements)', route)
        self.assertIn('data.org_units.length>10', route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
