import sqlite3
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


class PhaseTwoMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            if migration.name >= "0010_phase_two_employee_data.sql":
                break
            self.db.executescript(migration.read_text(encoding="utf-8"))

        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('admin','admin','Admin','hash','salt','system_admin')"
        )
        self.db.executescript("""
            INSERT INTO org_units(id,parent_id,kind,name) VALUES
              ('sector',NULL,'sector','Sector A'),
              ('division','sector','division','Division A'),
              ('center','division','center','Center A'),
              ('unit','center','unit','Unit A');
            INSERT INTO employees(
              id,employee_number,full_name,normalized_name,national_id_hash,
              org_unit_id,job_title,phone_number
            ) VALUES(
              'employee-1','100','Synthetic Employee','syntheticemployee',
              'test-hmac','unit','Technician','07800000000'
            );
        """)
        for migration in sorted(MIGRATIONS.glob("001*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_phase_two_tables_columns_and_indexes_exist(self):
        tables = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        self.assertTrue({
            "import_batches", "import_batch_rows", "employee_unit_history"
        }.issubset(tables))

        employee_columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(employees)")
        }
        org_columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(org_units)")
        }
        self.assertTrue({
            "source_type", "source_import_id", "source_row_number"
        }.issubset(employee_columns))
        self.assertTrue({
            "source_type", "source_import_id", "source_row_number"
        }.issubset(org_columns))

        indexes = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertTrue({
            "idx_import_batches_status_created",
            "idx_import_batches_creator",
            "idx_import_batch_rows_batch",
            "idx_employee_unit_history_employee",
            "idx_employee_unit_history_current",
            "idx_org_units_parent_active",
            "idx_employees_org_active",
        }.issubset(indexes))

    def test_existing_employee_assignment_is_backfilled(self):
        rows = self.db.execute(
            "SELECT employee_id,org_unit_id,valid_to,reason "
            "FROM employee_unit_history WHERE employee_id='employee-1'"
        ).fetchall()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["org_unit_id"], "unit")
        self.assertIsNone(rows[0]["valid_to"])
        self.assertEqual(rows[0]["reason"], "ترحيل أولي من السجل الحالي")

    def test_only_canonical_sector_division_center_unit_chain_is_allowed(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO org_units(id,parent_id,kind,name) "
                "VALUES('bad-center','sector','center','Bad Center')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO org_units(id,parent_id,kind,name) "
                "VALUES('bad-unit','division','unit','Bad Unit')"
            )

    def test_self_parent_and_duplicate_siblings_are_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE org_units SET parent_id='center' WHERE id='center'"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO org_units(id,parent_id,kind,name) "
                "VALUES('duplicate-unit','center','unit',' Unit A ')"
            )

    def test_parent_with_active_child_cannot_be_deactivated(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE org_units SET active=0 WHERE id='center'"
            )

    def test_active_employee_cannot_be_assigned_to_inactive_unit(self):
        self.db.execute(
            "INSERT INTO org_units(id,parent_id,kind,name) "
            "VALUES('division-2','sector','division','Division B')"
        )
        self.db.execute(
            "UPDATE org_units SET active=0 WHERE id='division-2'"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO employees(id,employee_number,full_name,normalized_name,"
                "national_id_hash,org_unit_id,phone_number) "
                "VALUES('employee-2','101','Synthetic Employee 2','syntheticemployee2',"
                "'test-hmac-2','division-2','07800000001')"
            )

    def test_required_hierarchy_triggers_exist(self):
        triggers = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='trigger'"
            )
        }
        self.assertTrue({
            "trg_org_units_insert_parent",
            "trg_org_units_update_parent",
            "trg_employee_active_org_insert",
            "trg_employee_active_org_update",
        }.issubset(triggers))


if __name__ == "__main__":
    unittest.main(verbosity=2)
