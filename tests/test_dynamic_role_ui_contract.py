import unittest
from pathlib import Path


class DynamicRoleUiContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.page = Path("public/roles-admin.html").read_text(encoding="utf-8")
        cls.script = Path("public/roles-admin.js").read_text(encoding="utf-8")
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_page_loads_authenticated_role_management_client(self):
        self.assertIn('/roles-admin.js', self.page)
        self.assertIn('/api/auth/me', self.script)
        self.assertIn('me.user.role!=="system_admin"', self.script)

    def test_roles_are_loaded_from_authoritative_api(self):
        self.assertIn('/api/admin/roles', self.script)
        self.assertIn('/api/admin/users', self.script)
        self.assertIn('role.active', self.script)

    def test_assignment_uses_authorized_api_and_confirmation(self):
        self.assertIn('/role', self.script)
        self.assertIn('role_id:role.id', self.script)
        self.assertIn('window.confirm', self.script)
        self.assertIn('user.role!==\"system_admin\"', self.worker)
        self.assertIn('user_role_assigned', self.worker)

    def test_user_management_permission_is_not_offered_as_dynamic_role(self):
        self.assertIn('!(role.permissions||[]).includes("users.manage")', self.script)
        self.assertIn('if(key==="users.manage")return false', self.worker)

    def test_assignment_does_not_claim_org_scope_is_implicit(self):
        self.assertIn('لا يمنح وصولاً إلى بيانات مؤسسة أو وحدة تنظيمية خارج النطاقات', self.page)
        self.assertIn('user_permission_scopes', self.worker)


if __name__ == "__main__":
    unittest.main(verbosity=2)
