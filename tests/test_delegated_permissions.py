from pathlib import Path
import sqlite3
import unittest


class DelegatedPermissionTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        migrations = sorted((Path(__file__).resolve().parents[1] / "migrations").glob("*.sql"))
        for migration in migrations:
            if migration.name != "0009_user_permissions.sql":
                self.db.executescript(migration.read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES('admin','admin','Admin','hash','salt','system_admin')"
        )
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES('hr','hruser','HR User','hash','salt','hr_manager')"
        )
        migration = next(m for m in migrations if m.name == "0009_user_permissions.sql")
        self.db.executescript(migration.read_text(encoding="utf-8"))

    def test_permission_catalog_and_database_table_exist(self):
        tables = {r[0] for r in self.db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertIn("user_permissions", tables)
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('"employees.read":"عرض سجل الموظفين"', source)
        self.assertIn('"stats.read":"عرض الإحصائيات"', source)

    def test_migration_grants_hr_manager_only_roster_access(self):
        grants = {row[0] for row in self.db.execute(
            "SELECT permission_key FROM user_permissions WHERE user_id='hr'"
        )}
        self.assertEqual(
            grants,
            {"employees.read", "employees.write", "org.read"},
        )

    def test_hr_default_grants_are_roster_only(self):
        grants = {row[0] for row in self.db.execute(
            "SELECT permission_key FROM user_permissions WHERE user_id='hr'"
        )}
        self.assertEqual(grants, {"employees.read", "employees.write", "org.read"})
        self.assertFalse({"requests.review", "requests.print", "badges.condition"} & grants)

    def test_permissions_are_user_scoped_and_revocable(self):
        # Migration 0009 grants the legacy HR manager the default read permission.
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM user_permissions WHERE user_id='hr' AND permission_key='employees.read'").fetchone()[0],
            1,
        )
        self.db.execute("DELETE FROM user_permissions WHERE user_id='hr' AND permission_key='employees.read'")
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM user_permissions WHERE user_id='hr' AND permission_key='employees.read'").fetchone()[0],
            0,
        )

    def test_deleting_user_cascades_delegated_permissions(self):
        self.assertGreater(
            self.db.execute("SELECT COUNT(*) FROM user_permissions WHERE user_id='hr'").fetchone()[0],
            0,
        )
        self.db.execute("DELETE FROM users WHERE id='hr'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM user_permissions").fetchone()[0], 0)

    def test_system_admin_bypasses_delegation_but_delegated_routes_check_permissions(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        helper = source.split("async function hasPermission", 1)[1].split("async function requirePermission", 1)[0]
        self.assertIn('user.role==="system_admin"', helper)
        self.assertIn('if(!await hasPermission(env,user,"employees.write"))', source)
        self.assertIn('if(!await hasPermission(env,user,"requests.review"))', source)
        self.assertIn('if(!await hasPermission(env,user,"requests.print"))', source)
        self.assertIn('if(!await hasPermission(env,user,"designs.write"))', source)
        self.assertIn('if(!await hasPermission(env,user,"org.write"))', source)
        self.assertIn('const permissionTarget=path.match(/^\\/api\\/admin\\/users\\/([0-9a-f-]+)\\/permissions$/i)', source)

    def test_revocation_is_checked_on_each_api_request(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("JOIN roles role ON role.id=assignment.role_id AND role.active=1", source)
        self.assertIn("JOIN role_permissions grant_row ON grant_row.role_id=role.id AND grant_row.permission_key=?", source)
        self.assertIn('if(path==="/api/auth/permissions"', source)
        self.assertIn("UNION SELECT grant_row.permission_key FROM user_role_assignments", source)
        self.assertIn("UNION SELECT assignment.user_id,grant_row.permission_key FROM user_role_assignments", source)
        self.assertIn("OR EXISTS (", source)
        self.assertIn("SELECT 1 FROM user_permissions WHERE user_id=? AND permission_key=?", source)
        self.assertIn('DELETE FROM user_permissions WHERE user_id=?', source)
        self.assertIn('user_permissions_replaced', source)

    def test_permission_catalog_contains_user_administration_keys(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('"users.read":"عرض حسابات المستخدمين"', source)
        self.assertIn('"users.manage":"إنشاء الحسابات وتعديلها وإيقافها ومنح الصلاحيات"', source)

    def test_hr_account_reactivation_is_permission_protected_and_audited(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        route = source.split('const enableUser=', 1)[1].split('if(path==="/api/admin/requests"', 1)[0]
        self.assertIn('hasPermission(env,user,"users.manage")', route)
        self.assertIn("'hr_account_enabled'", route)
        self.assertIn("active=1", route)

    def test_dashboard_reads_delegated_permissions_and_hides_ungranted_pages(self):
        app = (Path(__file__).resolve().parents[1] / "public" / "app.js").read_text(encoding="utf-8")
        self.assertIn('api("/api/auth/permissions")', app)
        self.assertIn("applyDelegatedDashboardAccess(grants)", app)
        self.assertIn('["requestsSection",grants.has("requests.read")]', app)

    def test_admin_permission_management_is_role_protected(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('/api/admin/permissions/catalog', source)
        self.assertIn('system_admin_permissions_are_immutable', source)
        self.assertIn('account_not_delegable', source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
