import sqlite3
import unittest


class CrossOrganizationScopeIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE org_units(id TEXT PRIMARY KEY,parent_id TEXT,kind TEXT,name TEXT,active INTEGER);
            CREATE TABLE user_permissions(user_id TEXT,permission_key TEXT);
            CREATE TABLE user_permission_scopes(user_id TEXT,permission_key TEXT,org_unit_id TEXT);
            CREATE TABLE employees(id TEXT PRIMARY KEY,employee_number TEXT,org_unit_id TEXT,active INTEGER);
            INSERT INTO org_units VALUES
              ('sector-a',NULL,'sector','Sector A',1),
              ('division-a','sector-a','division','Division A',1),
              ('center-a','division-a','center','Center A',1),
              ('sector-b',NULL,'sector','Sector B',1),
              ('division-b','sector-b','division','Division B',1),
              ('center-b','division-b','center','Center B',1);
            INSERT INTO employees VALUES
              ('emp-a','A-1','center-a',1),
              ('emp-b','B-1','center-b',1);
            INSERT INTO user_permissions VALUES
              ('user-a','employees.read'),('user-a','employees.write'),
              ('user-b','employees.read'),('user-b','employees.write');
            INSERT INTO user_permission_scopes VALUES
              ('user-a','employees.read','sector-a'),
              ('user-a','employees.write','sector-a'),
              ('user-b','employees.read','division-b'),
              ('user-b','employees.write','division-b');
        """)

    def tearDown(self):
        self.db.close()

    def allowed_employee_ids(self, user_id, permission):
        return {
            row[0] for row in self.db.execute("""
              WITH RECURSIVE allowed_units(id) AS (
                SELECT org_unit_id FROM user_permission_scopes
                WHERE user_id=? AND permission_key=?
                UNION
                SELECT child.id FROM org_units child
                JOIN allowed_units parent ON child.parent_id=parent.id
              )
              SELECT id FROM employees WHERE org_unit_id IN (SELECT id FROM allowed_units)
            """, (user_id, permission))
        }

    def has_scoped_permission(self, user_id, permission, resource_unit):
        return self.db.execute("""
          WITH RECURSIVE ancestors(id,parent_id) AS (
            SELECT id,parent_id FROM org_units WHERE id=?
            UNION ALL
            SELECT parent.id,parent.parent_id FROM org_units parent
            JOIN ancestors child ON child.parent_id=parent.id
          )
          SELECT 1 FROM user_permission_scopes scope
          JOIN user_permissions grant_row
            ON grant_row.user_id=scope.user_id
           AND grant_row.permission_key=scope.permission_key
          WHERE scope.user_id=? AND scope.permission_key=?
            AND scope.org_unit_id IN (SELECT id FROM ancestors)
          LIMIT 1
        """, (resource_unit, user_id, permission)).fetchone() is not None

    def test_each_user_sees_only_their_organization_subtree(self):
        self.assertEqual(self.allowed_employee_ids("user-a", "employees.read"), {"emp-a"})
        self.assertEqual(self.allowed_employee_ids("user-b", "employees.read"), {"emp-b"})

    def test_cross_organization_read_and_write_are_denied(self):
        self.assertTrue(self.has_scoped_permission("user-a", "employees.read", "center-a"))
        self.assertFalse(self.has_scoped_permission("user-a", "employees.read", "center-b"))
        self.assertTrue(self.has_scoped_permission("user-b", "employees.write", "center-b"))
        self.assertFalse(self.has_scoped_permission("user-b", "employees.write", "center-a"))

    def test_scope_at_parent_covers_descendants_not_siblings(self):
        self.assertTrue(self.has_scoped_permission("user-a", "employees.write", "division-a"))
        self.assertFalse(self.has_scoped_permission("user-a", "employees.write", "sector-b"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
