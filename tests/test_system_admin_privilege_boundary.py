import pathlib
import unittest


class SystemAdminPrivilegeBoundaryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = pathlib.Path("src/index.js").read_text(encoding="utf-8")

    def test_users_manage_is_reserved_after_system_admin_bypass(self):
        start = self.source.index("async function hasPermission(")
        end = self.source.index("\n}", start) + 2
        helper = self.source[start:end]
        admin = helper.index('if(user.role==="system_admin")return true;')
        reserved = helper.index('if(key==="users.manage")return false;')
        self.assertLess(admin, reserved)

    def test_permission_assignment_rejects_users_manage(self):
        marker = 'if(permissions.includes("users.manage")) return json({error:"users_manage_reserved_for_system_admin"},403);'
        self.assertIn(marker, self.source)

    def test_user_management_routes_still_use_permission_guard(self):
        self.assertIn('if(path==="/api/admin/users"&&method==="GET")', self.source)
        self.assertIn('if(!await hasPermission(env,user,"users.manage")) return json({error:"forbidden"},403);', self.source)


if __name__ == "__main__":
    unittest.main()
