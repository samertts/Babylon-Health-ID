import pathlib
import unittest


class ScopedAuthorizationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = pathlib.Path("src/index.js").read_text(encoding="utf-8")
        cls.migration = pathlib.Path("migrations/0013_user_permission_scopes.sql").read_text(encoding="utf-8")

    def test_scope_migration_creates_scoped_grants_without_global_backfill(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS user_permission_scopes", self.migration)
        self.assertIn("UNIQUE(user_id, permission_key, org_unit_id)", self.migration)
        self.assertIn("FOREIGN KEY(user_id, permission_key)", self.migration)
        self.assertNotIn("INSERT INTO user_permission_scopes", self.migration)

    def test_recursive_scope_query_requires_ancestor_relationship(self):
        start = self.source.index("async function hasScopedPermission(")
        end = self.source.index("\nasync function hasOrgScope(", start)
        helper = self.source[start:end]
        self.assertIn("WITH RECURSIVE ancestors", helper)
        self.assertIn("scope.org_unit_id IN (SELECT id FROM ancestors)", helper)
        self.assertIn("typeof orgUnitId!==\"string\"||!orgUnitId", helper)

    def test_employee_list_is_filtered_by_assigned_scope(self):
        self.assertIn("p.permission_key='employees.read'", self.source)
        self.assertIn("s.org_unit_id IN (SELECT id FROM ancestors)", self.source)

    def test_unassigned_and_import_workflows_fail_closed_for_delegated_users(self):
        self.assertIn('unassigned_employee_registry_is_admin_only', self.source)
        self.assertGreaterEqual(self.source.count('scoped_import_workflow_not_enabled'), 5)

    def test_scope_assignment_api_is_system_admin_only(self):
        self.assertIn('if(userScopes&&method==="PUT")', self.source)
        self.assertIn('if(user.role!=="system_admin")return json({error:"forbidden"},403);', self.source)
        self.assertIn('if(userScopes&&method==="GET")', self.source)


if __name__ == "__main__":
    unittest.main()
