import sqlite3
from pathlib import Path
import unittest


class InitialMigrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(":memory:")
        cls.db.row_factory = sqlite3.Row
        cls.db.executescript(
            "\n".join(p.read_text(encoding="utf-8") for p in sorted(Path("migrations").glob("*.sql")))
        )

    def test_required_tables_exist(self):
        actual = {
            row["name"]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        expected = {
            "users", "sessions", "org_units", "employees", "badge_designs",
            "badge_requests", "settings", "audit_logs",
            "verification_tokens", "login_attempts",
        }
        self.assertTrue(expected.issubset(actual))

    def test_employee_org_history_migration_exists(self):
        tables = {
            row["name"]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        indexes = {
            row["name"]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertIn("employee_org_history", tables)
        self.assertIn("idx_employee_org_history_employee_changed", indexes)

    def test_badge_number_column_and_unique_index_exist(self):
        columns = {
            row["name"]
            for row in self.db.execute("PRAGMA table_info(badge_requests)")
        }
        indexes = {
            row["name"]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertIn("badge_number", columns)
        self.assertIn("valid_until", columns)
        self.assertIn("badge_condition", columns)
        self.assertIn("condition_note", columns)
        self.assertIn("condition_updated_at", columns)
        employee_columns = {
            row["name"]
            for row in self.db.execute("PRAGMA table_info(employees)")
        }
        self.assertIn("phone_number", employee_columns)
        self.assertIn("idx_badge_requests_number", indexes)

    def test_only_one_system_admin_is_allowed(self):
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('u1','admin1','Admin','hash','salt','system_admin')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
                "VALUES('u2','admin2','Admin 2','hash','salt','system_admin')"
            )

    def test_only_one_active_design_is_allowed(self):
        self.db.execute(
            "INSERT INTO badge_designs(id,name,approved,active) VALUES('d1','Design 1',1,1)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_designs(id,name,approved,active) VALUES('d2','Design 2',1,1)"
            )

    def test_auth_and_audit_maintenance_indexes_exist(self):
        indexes = {row[0] for row in self.db.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        self.assertIn("idx_login_attempts_window", indexes)
        self.assertIn("idx_audit_actor_created", indexes)
        self.assertIn("idx_badge_requests_employee_status", indexes)

    def test_employee_identifiers_are_unique(self):
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('e1','100','Test Employee','testemployee','hmac-1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
                "VALUES('e2','101','Test Employee 2','testemployee2','hmac-1')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
                "VALUES('e3','100','Test Employee 3','testemployee3','hmac-3')"
            )

    def test_invalid_user_role_is_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
                "VALUES('u1','badrole','Bad','hash','salt','employee')"
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
