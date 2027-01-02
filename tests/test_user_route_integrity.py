import pathlib
import unittest


class UserRouteIntegrityTests(unittest.TestCase):
    def test_admin_users_get_route_is_defined_once(self):
        source = pathlib.Path("src/index.js").read_text(encoding="utf-8")
        route = 'if(path==="/api/admin/users"&&method==="GET")'
        self.assertEqual(source.count(route), 1)

    def test_admin_users_get_returns_permission_aware_user_records(self):
        source = pathlib.Path("src/index.js").read_text(encoding="utf-8")
        start = source.index('if(path==="/api/admin/users"&&method==="GET")')
        end = source.index("\n  }", start) + 4
        handler = source[start:end]
        self.assertIn("SELECT u.id,u.username,u.display_name,u.role,u.active,u.created_at", handler)
        self.assertIn("assigned_role.id=assignment.role_id", handler)
        self.assertIn("assigned_role_id", handler)
        self.assertIn("assigned_role_name", handler)
        self.assertIn("user_permissions", handler)
        self.assertIn("permissions:byUser[row.id]||[]", handler)


if __name__ == "__main__":
    unittest.main()
