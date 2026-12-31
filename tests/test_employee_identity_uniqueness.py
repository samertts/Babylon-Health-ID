from pathlib import Path
import sqlite3
import unittest


class EmployeeIdentityUniquenessTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        for migration in sorted(Path("migrations").glob("*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def insert_employee(self, employee_number, national_hash):
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) VALUES(?,?,?,?,?)",
            (employee_number, employee_number, "موظف تجريبي", "موظفتجريبي", national_hash),
        )

    def test_employee_number_is_unique_case_insensitively(self):
        self.insert_employee("emp-100", "hash-100")
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_employee("EMP- 100", "hash-101")

    def test_national_id_hash_is_unique(self):
        self.insert_employee("emp-200", "hash-200")
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_employee("emp-201", "hash-200")

    def test_distinct_employee_number_and_national_id_are_allowed(self):
        self.insert_employee("emp-300", "hash-300")
        self.insert_employee("emp-301", "hash-301")
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM employees").fetchone()[0], 2
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
