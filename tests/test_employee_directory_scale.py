"""Synthetic SQLite scale smoke test for the employee directory query contract.

This is a local SQLite regression/performance smoke test, not a Cloudflare D1
benchmark or production capacity certification. It uses synthetic records only.
"""
import sqlite3
import statistics
import time
import unittest


class EmployeeDirectoryScaleSmokeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(":memory:")
        cls.db.execute(
            """CREATE TABLE employees (
                id TEXT PRIMARY KEY,
                employee_number TEXT NOT NULL,
                full_name TEXT NOT NULL,
                job_title TEXT,
                org_unit_id TEXT NOT NULL,
                active INTEGER NOT NULL
            )"""
        )
        cls.db.execute("CREATE TABLE org_units (id TEXT PRIMARY KEY, name TEXT NOT NULL)")
        cls.db.executemany(
            "INSERT INTO org_units(id,name) VALUES(?,?)",
            [(f"unit-{i}", f"Health Unit {i}") for i in range(10)],
        )
        cls.db.executemany(
            """INSERT INTO employees
               (id,employee_number,full_name,job_title,org_unit_id,active)
               VALUES(?,?,?,?,?,?)""",
            (
                (
                    f"emp-{i:06d}",
                    f"JOB-{i:06d}",
                    f"Employee {i:06d}",
                    "Medical Laboratory",
                    f"unit-{i % 10}",
                    0 if i % 7 == 0 else 1,
                )
                for i in range(57_000)
            ),
        )
        cls.db.executescript(
            """
            CREATE INDEX idx_employees_directory_name_id
              ON employees(full_name COLLATE NOCASE,id);
            CREATE INDEX idx_employees_directory_unit_status_name
              ON employees(org_unit_id,active,full_name COLLATE NOCASE,id);
            CREATE INDEX idx_employees_directory_status_name
              ON employees(active,full_name COLLATE NOCASE,id);
            """
        )
        cls.db.commit()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def test_keyset_pages_have_no_duplicates_or_missing_rows(self):
        cursor = None
        seen = []
        while True:
            if cursor is None:
                rows = self.db.execute(
                    """SELECT id,full_name FROM employees
                       ORDER BY full_name COLLATE NOCASE,id LIMIT 101"""
                ).fetchall()
            else:
                rows = self.db.execute(
                    """SELECT id,full_name FROM employees
                       WHERE full_name COLLATE NOCASE > ? COLLATE NOCASE
                          OR (full_name COLLATE NOCASE = ? COLLATE NOCASE AND id > ?)
                       ORDER BY full_name COLLATE NOCASE,id LIMIT 101""",
                    (cursor[1], cursor[1], cursor[0]),
                ).fetchall()
            has_more = len(rows) > 100
            page = rows[:100]
            seen.extend(row[0] for row in page)
            if not has_more:
                break
            cursor = (page[-1][0], page[-1][1])
        self.assertEqual(len(seen), 57_000)
        self.assertEqual(len(set(seen)), 57_000)

    def test_filter_and_count_contract_at_57k(self):
        total, active, inactive = self.db.execute(
            """SELECT COUNT(*),
                      SUM(CASE WHEN active=1 THEN 1 ELSE 0 END),
                      SUM(CASE WHEN active=0 THEN 1 ELSE 0 END)
               FROM employees WHERE org_unit_id=?""",
            ("unit-3",),
        ).fetchone()
        self.assertEqual(total, 5_700)
        self.assertEqual(active + inactive, total)
        self.assertGreater(active, 0)
        self.assertGreater(inactive, 0)

    def test_directory_query_plan_uses_ordering_index(self):
        plan = self.db.execute(
            """EXPLAIN QUERY PLAN
               SELECT id,full_name FROM employees
               ORDER BY full_name COLLATE NOCASE,id LIMIT 100"""
        ).fetchall()
        details = " ".join(str(row[-1]) for row in plan)
        self.assertIn("idx_employees_directory_name_id", details)

    def test_reports_non_gating_57k_query_timings(self):
        samples = []
        for _ in range(9):
            started = time.perf_counter()
            self.db.execute(
                """SELECT id,full_name FROM employees
                   ORDER BY full_name COLLATE NOCASE,id LIMIT 100"""
            ).fetchall()
            self.db.execute(
                """SELECT COUNT(*) FROM employees
                   WHERE instr(lower(employee_number),lower(?))>0
                      OR instr(lower(full_name),lower(?))>0""",
                ("JOB-000", "Employee 000"),
            ).fetchone()
            samples.append((time.perf_counter() - started) * 1000)
        p95 = statistics.quantiles(samples, n=20, method="inclusive")[18]
        print(f"Synthetic SQLite 57k smoke p95 (page + substring count): {p95:.2f} ms")
        self.assertGreater(p95, 0)


if __name__ == "__main__":
    unittest.main()
