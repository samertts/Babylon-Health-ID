"""Synthetic 57k employee registry scale regression test.

This is a local SQLite/D1-schema proxy, not a substitute for remote D1 load
testing. It creates synthetic data only and never connects to production.
"""
import sqlite3
import time
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
EMPLOYEE_COUNT = 57_000


class EmployeeScale57kTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(":memory:")
        cls.db.execute("PRAGMA foreign_keys=ON")
        for migration in sorted((ROOT / "migrations").glob("*.sql")):
            cls.db.executescript(migration.read_text(encoding="utf-8"))

        cls.db.execute(
            "INSERT INTO org_units(id,parent_id,kind,name) VALUES(?,?,?,?)",
            ("scale-sector", None, "sector", "Synthetic scale test sector"),
        )
        rows = (
            (
                f"scale-emp-{n:06d}",
                f"BAB-{n:06d}",
                f"Employee Synthetic {n:06d}",
                f"employee-synthetic-{n:06d}",
                f"synthetic-national-hmac-{n:06d}",
                "scale-sector",
                "Synthetic job",
                1 if n % 20 else 0,
            )
            for n in range(EMPLOYEE_COUNT)
        )
        started = time.perf_counter()
        cls.db.executemany(
            """INSERT INTO employees
               (id,employee_number,full_name,normalized_name,national_id_hash,
                org_unit_id,job_title,active)
               VALUES(?,?,?,?,?,?,?,?)""",
            rows,
        )
        cls.db.commit()
        cls.seed_seconds = time.perf_counter() - started

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def _timed(self, sql, params=(), repeats=100):
        started = time.perf_counter()
        for _ in range(repeats):
            self.db.execute(sql, params).fetchall()
        return (time.perf_counter() - started) * 1000 / repeats

    def test_57k_rows_are_present_and_unique(self):
        count, distinct_numbers = self.db.execute(
            "SELECT COUNT(*), COUNT(DISTINCT employee_number) FROM employees"
        ).fetchone()
        self.assertEqual(count, EMPLOYEE_COUNT)
        self.assertEqual(distinct_numbers, EMPLOYEE_COUNT)

    def test_employee_number_lookup_uses_index_and_is_fast(self):
        plan = " ".join(
            str(row[3])
            for row in self.db.execute(
                "EXPLAIN QUERY PLAN SELECT id FROM employees WHERE employee_number=?",
                ("BAB-056999",),
            )
        )
        self.assertIn("INDEX", plan.upper(), plan)
        latency_ms = self._timed(
            "SELECT id,full_name,org_unit_id,active FROM employees WHERE employee_number=?",
            ("BAB-056999",),
        )
        self.assertLess(latency_ms, 25, f"average exact lookup {latency_ms:.2f} ms")

    def test_normalized_name_lookup_uses_index(self):
        plan = " ".join(
            str(row[3])
            for row in self.db.execute(
                "EXPLAIN QUERY PLAN SELECT id FROM employees WHERE normalized_name=?",
                ("employee-synthetic-056999",),
            )
        )
        self.assertIn("INDEX", plan.upper(), plan)
        latency_ms = self._timed(
            "SELECT id,employee_number FROM employees WHERE normalized_name=?",
            ("employee-synthetic-056999",),
        )
        self.assertLess(latency_ms, 25, f"average name lookup {latency_ms:.2f} ms")

    def test_paged_directory_query_is_bounded(self):
        sql = """SELECT id,employee_number,full_name,job_title
                 FROM employees
                 WHERE org_unit_id=? AND active=1
                 ORDER BY employee_number
                 LIMIT 50 OFFSET 500"""
        started = time.perf_counter()
        rows = self.db.execute(sql, ("scale-sector",)).fetchall()
        elapsed_ms = (time.perf_counter() - started) * 1000
        self.assertLessEqual(len(rows), 50)
        self.assertLess(elapsed_ms, 250, f"page query {elapsed_ms:.2f} ms")

    def test_registry_count_is_consistent(self):
        active, inactive = self.db.execute(
            "SELECT SUM(active=1), SUM(active=0) FROM employees"
        ).fetchone()
        self.assertEqual(active + inactive, EMPLOYEE_COUNT)
        self.assertEqual(inactive, EMPLOYEE_COUNT // 20)


if __name__ == "__main__":
    unittest.main(verbosity=2)
