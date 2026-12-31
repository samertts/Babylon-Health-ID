from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class EmployeeDirectoryPaginationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        cls.app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        cls.html = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
        cls.migration = (ROOT / "migrations" / "0014_employee_directory_indexes.sql").read_text(encoding="utf-8")
        start = cls.source.index('if(path==="/api/hr/employees"&&method==="GET")')
        end = cls.source.index('if(path==="/api/admin/users"&&method==="POST")', start)
        cls.route = cls.source[start:end]

    def test_api_uses_bounded_page_size_and_keyset_cursor(self):
        self.assertIn('Math.min(100,Math.max(1,limitRaw))', self.route)
        self.assertIn('next_cursor:nextCursor', self.route)
        self.assertIn('e.full_name COLLATE NOCASE>? COLLATE NOCASE', self.route)
        self.assertIn('ORDER BY e.full_name COLLATE NOCASE,e.id LIMIT ?', self.route)
        self.assertNotIn('LIMIT 1000', self.route)

    def test_search_and_filters_are_applied_in_database_query(self):
        for token in ('params.get("q")', 'params.get("status")', 'params.get("unit_id")',
                      'instr(lower(e.employee_number)', 'e.active=1', 'e.active=0',
                      'e.org_unit_id=?'):
            self.assertIn(token, self.route)
        self.assertIn('total:Number(counts?.total||0)', self.route)
        self.assertIn('active:Number(counts?.active||0)', self.route)

    def test_organizational_scope_is_retained_in_count_and_page_queries(self):
        self.assertEqual(self.route.count("WITH RECURSIVE allowed_units"), 1)
        self.assertIn("const countSql=scopeCte+", self.route)
        self.assertIn("const listSql=scopeCte+", self.route)
        self.assertIn("permission_key='employees.read'", self.route)
        self.assertEqual(self.route.count("e.org_unit_id IN (SELECT id FROM allowed_units)"), 1)

    def test_directory_indexes_support_sort_and_filter_paths(self):
        self.assertIn('idx_employees_directory_name_id', self.migration)
        self.assertIn('idx_employees_directory_unit_status_name', self.migration)
        self.assertIn('idx_employees_directory_status_name', self.migration)

    def test_ui_requests_pages_and_exports_only_current_page(self):
        self.assertIn('/api/hr/employees?', self.app)
        self.assertIn('employeeNextPage', self.app)
        self.assertIn('employeePrevPage', self.app)
        self.assertIn('employeePageSize', self.app)
        self.assertIn('تصدير الصفحة الحالية فقط', self.app)
        self.assertIn('id="employeeNextPage"', self.html)
        self.assertIn('id="employeePrevPage"', self.html)


if __name__ == "__main__":
    unittest.main()
