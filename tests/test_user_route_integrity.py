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
        self.assertIn("SELECT id,username,display_name,role,active,created_at FROM users", handler)
        self.assertIn("user_permissions", handler)
        self.assertIn("permissions:byUser[row.id]||[]", handler)


if __name__ == "__main__":
    unittest.main()
