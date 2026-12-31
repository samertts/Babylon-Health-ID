from pathlib import Path
import unittest


class StagedImportContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")
        cls.client = Path("public/app.js").read_text(encoding="utf-8")

    def test_preview_is_permission_checked_and_bounded(self):
        start = self.worker.index('if(path==="/api/hr/imports/preview"&&method==="POST")')
        end = self.worker.index("const importFinalize=path.match", start)
        route = self.worker[start:end]
        self.assertIn('data.rows.length>10', route)
        self.assertIn('hasPermission(env,user,"employees.write")', route)
        self.assertIn('hasPermission(env,user,"org.write")', route)
        self.assertIn("INSERT INTO import_batches", route)
        self.assertIn("INSERT INTO import_batch_rows", route)
        self.assertIn("employee_already_registered_skipped", route)
        self.assertIn("skip_existing:skipExisting", route)
        self.assertIn("identity_conflict_existing_number_or_national_id", route)

    def test_finalize_requires_complete_staging_and_audits(self):
        start = self.worker.index("const importFinalize=path.match")
        end = self.worker.index("const importDetail=path.match", start)
        route = self.worker[start:end]
        self.assertIn('batch.status!=="preparing"', route)
        self.assertIn("import_incomplete", route)
        self.assertIn("import_preview_completed", route)
        self.assertIn("env.DB.batch([", route)

    def test_approval_and_cancellation_are_state_checked(self):
        cancel_start = self.worker.index("const importCancel=path.match")
        approve_start = self.worker.index("const importApprove=path.match", cancel_start)
        approve_end = self.worker.index("const employeeMove=path.match", approve_start)
        cancel_route = self.worker[cancel_start:approve_start]
        approve_route = self.worker[approve_start:approve_end]
        self.assertIn("import_cancelled", cancel_route)
        self.assertIn("env.DB.batch([", cancel_route)
        self.assertIn('batch.status!=="staged"', approve_route)
        self.assertIn("import_approved", approve_route)
        self.assertIn("const statements=[", approve_route)
        self.assertIn("env.DB.batch(statements)", approve_route)
        self.assertIn("skip_existing", approve_route)
        self.assertIn("skipped:Number(skipped?.total||0)", approve_route)

    def test_employee_and_org_unit_clients_use_staged_chunk_uploads(self):
        self.assertIn("/api/hr/imports/preview", self.client)
        self.assertIn("/finalize", self.client)
        self.assertIn('continueEmployeeImportUpload', self.client)
        self.assertIn('continueOrgImportUpload', self.client)
        self.assertIn('orgImportChunkRow', self.client)

    def test_local_employee_preflight_normalizes_and_detects_duplicates(self):
        self.assertIn("function normalizeEmployeeNumberKey(value)", self.client)
        self.assertIn("function normalizeImportPhone(value)", self.client)
        self.assertIn("function normalizeImportName(value)", self.client)
        self.assertIn("function inspectEmployeeImportRows(rows)", self.client)
        self.assertIn("رقم وظيفي مكرر داخل الملف", self.client)
        self.assertIn("رقم وطني مكرر داخل الملف", self.client)
        self.assertIn("رقم الهاتف مستخدم في سجل آخر داخل الملف", self.client)
        self.assertIn("stagedExcelRows=inspectEmployeeImportRows(mappedRows)", self.client)

    def test_manual_employee_save_runs_local_preflight_before_api(self):
        start = self.client.index('$("#addEmployee").onclick=async()=>')
        end = self.client.index("\n\nfunction orgKindLabel", start)
        block = self.client[start:end]
        self.assertIn("inspectEmployeeImportRows", block)
        self.assertLess(block.index("candidate.valid"), block.index("await api("))
        self.assertIn("candidate.phone_number", block)


if __name__ == "__main__":
    unittest.main(verbosity=2)
