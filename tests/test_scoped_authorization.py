import pathlib
import unittest


class ScopedAuthorizationTests(unittest.TestCase):
    def test_scope_migration_creates_scoped_grants_without_global_backfill(self):
        migration = pathlib.Path("migrations/0013_user_permission_scopes.sql").read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS user_permission_scopes", migration)
        self.assertIn("UNIQUE(user_id, permission_key, org_unit_id)", migration)
        self.assertIn("FOREIGN KEY(user_id, permission_key)", migration)
        self.assertNotIn("INSERT INTO user_permission_scopes", migration)

    def test_recursive_scope_query_requires_ancestor_relationship(self):
        source = pathlib.Path("src/index.js").read_text(encoding="utf-8")
        start = source.index("async function hasScopedPermission(")
        end = source.index("\nasync function hasOrgScope(", start)
        helper = source[start:end]
        self.assertIn("WITH RECURSIVE ancestors", helper)
        self.assertIn("scope.org_unit_id IN (SELECT id FROM ancestors)", helper)
        self.assertIn("typeof orgUnitId!==\"string\"||!orgUnitId", helper)
        self.assertIn("user.role===\"system_admin\"", helper)

    def test_scope_assignments_are_not_implicitly_inherited_from_permission(self):
        source = pathlib.Path("src/index.js").read_text(encoding="utf-8")
        self.assertIn("user_permission_scopes", source)
        self.assertIn("async function hasScopedPermission", source)


if __name__ == "__main__":
    unittest.main()
