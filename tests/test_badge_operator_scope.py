from pathlib import Path
import sqlite3
import unittest


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


class BadgeOperatorRoleTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        migrations = sorted(MIGRATIONS.glob("*.sql"))
        for migration in migrations:
            if migration.name != "0009_user_permissions.sql":
                self.db.executescript(migration.read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('admin','admin','Admin','hash','salt','system_admin')"
        )
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('operator','operator','Badge Operator','hash','salt','hr_manager')"
        )
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('other','other','Other Operator','hash','salt','hr_manager')"
        )
        self.db.executescript(
            "INSERT INTO org_units(id,parent_id,kind,name) VALUES"
            "('sector-a',NULL,'sector','Sector A'),"
            "('center-a','sector-a','center','Center A'),"
            "('sector-b',NULL,'sector','Sector B'),"
            "('center-b','sector-b','center','Center B');"
        )
        self.db.execute(
            "INSERT INTO user_role_assignments(user_id,role_id,assigned_by) "
            "VALUES('operator','role-badge-operator','admin')"
        )
        self.db.execute(
            "INSERT INTO user_role_assignments(user_id,role_id,assigned_by) "
            "VALUES('other','role-badge-operator','admin')"
        )
        self.db.executescript(
            (MIGRATIONS / "0009_user_permissions.sql").read_text(encoding="utf-8")
        )
        self.db.execute("DELETE FROM user_permissions WHERE user_id IN ('operator','other')")
        self.db.execute(
            "INSERT INTO user_permission_scopes(id,user_id,permission_key,org_unit_id,granted_by) "
            "VALUES('scope-a','operator','requests.read','sector-a','admin')"
        )

    def tearDown(self):
        self.db.close()

    def test_badge_operator_role_is_system_managed_and_has_exact_permissions(self):
        role = self.db.execute(
            "SELECT code,system_managed,active FROM roles WHERE id='role-badge-operator'"
        ).fetchone()
        self.assertEqual(tuple(role), ("badge_operator", 1, 1))
        grants = {
            row[0] for row in self.db.execute(
                "SELECT permission_key FROM role_permissions WHERE role_id='role-badge-operator'"
            )
        }
        self.assertEqual(
            grants,
            {"requests.read", "requests.review", "requests.print", "badges.condition"},
        )

    def test_role_scope_table_is_not_coupled_to_legacy_user_permissions(self):
        targets = {
            row[2] for row in self.db.execute(
                "PRAGMA foreign_key_list(user_permission_scopes)"
            )
        }
        self.assertNotIn("user_permissions", targets)
        self.assertIn("users", targets)
        self.assertIn("org_units", targets)

    def test_explicit_sector_scope_includes_children_but_not_sibling_sector(self):
        rows = self.db.execute(
            """
            WITH RECURSIVE scoped_units(id) AS (
              SELECT org_unit_id FROM user_permission_scopes
              WHERE user_id=? AND permission_key='requests.read'
              UNION
              SELECT child.id FROM org_units child
              JOIN scoped_units parent ON child.parent_id=parent.id
            )
            SELECT id FROM scoped_units ORDER BY id
            """,
            ("operator",),
        ).fetchall()
        self.assertEqual({row[0] for row in rows}, {"sector-a", "center-a"})
        self.assertNotIn("sector-b", {row[0] for row in rows})
        self.assertNotIn("center-b", {row[0] for row in rows})

    def test_account_without_scope_has_no_visible_request_units(self):
        rows = self.db.execute(
            """
            WITH RECURSIVE scoped_units(id) AS (
              SELECT org_unit_id FROM user_permission_scopes
              WHERE user_id=? AND permission_key='requests.read'
              UNION
              SELECT child.id FROM org_units child
              JOIN scoped_units parent ON child.parent_id=parent.id
            )
            SELECT id FROM scoped_units
            """,
            ("other",),
        ).fetchall()
        self.assertEqual(rows, [])

    def test_role_assignment_and_scope_enforcement_are_server_side(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('requestedRole==="badge_operator"', source)
        self.assertIn('badge_operator_role_not_migrated', source)
        self.assertIn('DELETE FROM user_permissions WHERE user_id=?', source)
        self.assertIn('DELETE FROM user_permission_scopes WHERE user_id=?', source)
        self.assertIn('DELETE FROM user_permission_scopes WHERE user_id IN (SELECT user_id FROM user_role_assignments WHERE role_id=?)', source)
        self.assertIn('PRAGMA foreign_key_list(user_permission_scopes)', source)
        self.assertIn('"employee_identity_change_requests"', source)
        self.assertIn('"user_role_assignments"', source)
        self.assertIn('role.code==="badge_operator"', source)
        self.assertIn('SELECT id,role,active FROM users WHERE id=?', source)
        self.assertIn('assigned_role_code:user.assigned_role_code||null', source)
        self.assertIn('p.permission_key FROM user_role_assignments', source)
        self.assertIn('Number(role.system_managed)', source)
        self.assertIn('badge_operator_permissions_are_fixed', source)

    def test_every_badge_request_operation_checks_organization_scope(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("WITH RECURSIVE scoped_units(id)", source)
        for permission in (
            "requests.read",
            "requests.review",
            "requests.print",
            "badges.condition",
        ):
            self.assertIn(f'hasScopedPermission(env,user,"{permission}"', source)
        self.assertIn('request_not_found_or_out_of_scope', source)
        self.assertIn('WHERE e.org_unit_id IN (SELECT id FROM scoped_units)', source)

    def test_badge_operator_is_visible_in_admin_ui_but_not_hr_employee_panel(self):
        app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        self.assertIn('const assignedRole=d.user.assigned_role_code||null', app)
        self.assertIn('else if(assignedRole){initializeAdminPages(hasAdminAccess,hasHrAccess);if(hasAdminAccess)applyDelegatedDashboardAccess(grants)', app)
        self.assertIn('window.currentUserRole!=="system_admin"&&grants.has("requests.read")', app)
        self.assertIn('window.currentUserRole==="system_admin"', app)
        self.assertIn('grants.has("requests.review")', app)
        self.assertIn('grants.has("requests.print")', app)


if __name__ == "__main__":
    unittest.main(verbosity=2)
