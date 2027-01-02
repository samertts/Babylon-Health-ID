import sqlite3
import unittest
from pathlib import Path


class DynamicRoleUiContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.page = Path("public/roles-admin.html").read_text(encoding="utf-8")
        cls.dashboard = Path("public/index.html").read_text(encoding="utf-8")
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
        self.assertIn('user.role==="system_admin"', self.worker)
        self.assertIn('user_role_assigned', self.worker)

    def test_user_management_permission_is_not_offered_as_dynamic_role(self):
        self.assertIn('!(role.permissions||[]).includes("users.manage")', self.script)
        self.assertIn('if(key==="users.manage")return false', self.worker)

    def test_assignment_does_not_claim_org_scope_is_implicit(self):
        self.assertIn('لا يمنح وصولاً إلى بيانات مؤسسة أو وحدة تنظيمية خارج النطاقات', self.page)
        self.assertIn('user_permission_scopes', self.worker)

    def test_current_role_is_returned_and_shown_before_replacement(self):
        self.assertIn('assigned_role_id', self.worker)
        self.assertIn('assigned_role_code', self.worker)
        self.assertIn('assigned_role_name', self.worker)
        self.assertIn('assigned_role_active', self.worker)
        self.assertIn('id="currentAssignment"', self.page)
        self.assertIn('function renderCurrentAssignment()', self.script)
        self.assertIn('الدور الديناميكي الحالي', self.script)
        self.assertIn('user.assigned_role_id===role.id', self.script)

    def test_role_options_respect_legacy_hr_account_policy(self):
        self.assertIn("function roleOptionsFor(user)", self.script)
        self.assertIn('hr_manager:["employees.read","employees.write","org.read"]', self.script)
        self.assertIn('badge_operator:["badges.condition","requests.print","requests.read","requests.review"]', self.script)
        self.assertIn('permissions.length===expected.length', self.script)
        self.assertIn("renderRoleOptions()", self.script)
        role_route = self.worker.split("const userRoleTarget=path.match", 1)[1].split("const userScopes=path.match", 1)[0]
        self.assertIn("role_permissions_exceed_account_policy", role_route)
        self.assertIn('selected.code==="badge_operator"', role_route)
        self.assertIn("user_role_profiles", role_route)
        self.assertIn("DELETE FROM user_permission_scopes", role_route)

    def test_permission_manager_displays_badge_role_permissions_and_scopes(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        html = Path("public/index.html").read_text(encoding="utf-8")
        for key in ("requests.read","requests.review","requests.print","badges.condition"):
            self.assertIn(key, app)
            self.assertIn(key, html)
        self.assertIn('account.assigned_role_code==="badge_operator"', app)
        self.assertIn('grantedForScopes', app)
        self.assertIn('badge_operator', self.script)

    def test_role_management_is_reachable_from_admin_dashboard(self):
        self.assertIn('href="/roles-admin.html"', self.dashboard)
        self.assertIn('إدارة الأدوار والصلاحيات', self.dashboard)

    def test_admin_users_role_query_executes_and_preserves_unassigned_users(self):
        query_start = self.worker.index("const rows=await env.DB.prepare(`SELECT u.id")
        sql_start = self.worker.index("`", query_start) + 1
        sql_end = self.worker.index("`).all();", sql_start)
        role_query = self.worker[sql_start:sql_end]
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE users (
                id TEXT PRIMARY KEY, username TEXT, display_name TEXT,
                role TEXT, active INTEGER, created_at TEXT
            );
            CREATE TABLE roles (
                id TEXT PRIMARY KEY, code TEXT, name TEXT, active INTEGER
            );
            CREATE TABLE user_role_assignments (
                user_id TEXT PRIMARY KEY, role_id TEXT
            );
            INSERT INTO users VALUES
                ('u1', 'operator1', 'Operator One', 'hr_manager', 1, '2027-01-01'),
                ('u2', 'operator2', 'Operator Two', 'hr_manager', 1, '2027-01-02');
            INSERT INTO roles VALUES
                ('r1', 'hr_manager', 'مدير الموارد البشرية', 1);
            INSERT INTO user_role_assignments VALUES ('u1', 'r1');
            """
        )
        rows = db.execute(role_query).fetchall()
        self.assertEqual(len(rows), 2)
        assigned = db.execute(role_query).fetchall()[0]
        self.assertEqual(assigned[6], "r1")
        self.assertEqual(assigned[7], "hr_manager")
        self.assertEqual(assigned[8], "مدير الموارد البشرية")
        self.assertEqual(assigned[9], 1)
        unassigned = db.execute(role_query).fetchall()[1]
        self.assertIsNone(unassigned[6])
        db.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
