from pathlib import Path
import unittest


class BulkEmployeeImportContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")
        cls.client = Path("public/app.js").read_text(encoding="utf-8")

    def test_legacy_bulk_endpoint_requires_staged_import(self):
        start = self.worker.index('path==="/api/hr/employees/bulk"')
        end = self.worker.index('path==="/api/hr/employees"&&method==="GET"', start)
        route = self.worker[start:end]
        self.assertIn('requireRole(user,["system_admin","hr_manager"])', route)
        self.assertIn("staged_import_required", route)
        self.assertNotIn("INSERT INTO employees", route)

    def test_ui_uses_staged_server_review_instead_of_unbounded_direct_import(self):
        self.assertIn("/api/hr/imports/preview", self.client)
        self.assertIn("/api/hr/imports/", self.client)
        self.assertIn("activeEmployeeImportId", self.client)
        self.assertIn("source_filename", self.client)

    def test_employee_search_and_empty_state_are_present(self):
        self.assertIn('$("#employeeSearch")?.addEventListener("input",renderEmployeeRows)', self.client)
        self.assertIn("لا توجد نتائج مطابقة", self.client)
        self.assertIn("جارٍ تحميل سجل الموظفين", self.client)


if __name__ == "__main__":
    unittest.main(verbosity=2)
