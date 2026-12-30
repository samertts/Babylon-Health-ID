from pathlib import Path
import unittest


class PhaseTwoEmployeeDataContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")
        cls.client = Path("public/app.js").read_text(encoding="utf-8")
        cls.html = Path("public/index.html").read_text(encoding="utf-8")
        cls.migration = Path("migrations/0003_phase_two_employee_data.sql").read_text(encoding="utf-8")

    def test_import_batches_and_row_level_validation_are_persisted(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS import_batches", self.migration)
        self.assertIn("CREATE TABLE IF NOT EXISTS import_batch_rows", self.migration)
        self.assertIn('path==="/api/hr/imports/preview"&&method==="POST"', self.worker)
        self.assertIn("errors_json", self.worker)
        self.assertIn("warnings_json", self.worker)
        self.assertIn("national_id_hash:nationalHash", self.worker)
        self.assertNotIn("national_id:national", self.worker)

    def test_unapproved_import_can_be_cancelled_but_approved_import_cannot(self):
        self.assertIn("only_unapproved_imports_can_be_cancelled", self.worker)
        self.assertIn("batch.status!==\"staged\"", self.worker)
        self.assertIn('"/api/hr/imports/"+activeEmployeeImportId+"/cancel"', self.client)
        self.assertIn('"/api/hr/imports/"+activeOrgImportId+"/cancel"', self.client)

    def test_import_approval_is_audited_and_records_source_provenance(self):
        self.assertIn('path.match(/^\\/api\\/hr\\/imports\\/([0-9a-f-]+)\\/approve$/i)', self.worker)
        self.assertIn("source_type,source_import_id,source_row_number", self.worker)
        self.assertIn('"import_approved"', self.worker)
        self.assertIn("await env.DB.batch(statements)", self.worker)

    def test_employee_number_and_national_id_duplicates_are_checked(self):
        self.assertIn("duplicate_employee_number_in_file", self.worker)
        self.assertIn("duplicate_national_id_in_file", self.worker)
        self.assertIn("employee_number_already_exists", self.worker)
        self.assertIn("national_id_already_exists", self.worker)
        self.assertIn("possible_duplicate_name_in_registry", self.worker)

    def test_duplicate_checks_are_batched_and_import_transitions_are_guarded(self):
        self.assertIn("start+=200", self.worker)
        self.assertIn("activeUnitIds", self.worker)
        self.assertIn("WHERE id=? AND status='staged'", self.worker)
        self.assertIn("only_unapproved_imports_can_be_cancelled", self.worker)
        self.assertIn("import_commit_conflict_or_constraint_violation", self.worker)

    def test_organizational_hierarchy_is_strict_and_parent_first(self):
        self.assertIn('const allowed={sector:[],division:["sector"],center:["division"],unit:["center"]}', self.worker)
        self.assertIn("parent_reference_missing_or_not_before_child", self.worker)
        self.assertIn("orphan_org_unit_missing_parent", self.worker)
        self.assertIn("org_unit_cycle_not_allowed", self.worker)

    def test_employee_unit_moves_keep_history_and_cannot_be_bypassed_by_edit(self):
        self.assertIn("CREATE TABLE IF NOT EXISTS employee_unit_history", self.migration)
        self.assertIn('path.match(/^\\/api\\/hr\\/employees\\/([0-9a-f-]+)\\/move$/i)', self.worker)
        self.assertIn("employee_unit_moved", self.worker)
        self.assertIn("employee_unit_change_requires_move_endpoint", self.worker)
        self.assertIn('data-history-emp=', self.client)
        self.assertIn('data-move-emp=', self.client)

    def test_unassigned_employee_report_and_import_source_are_exposed(self):
        self.assertIn('path==="/api/hr/employees/unassigned"&&method==="GET"', self.worker)
        self.assertIn("source_type", self.worker)
        self.assertIn("showUnassignedEmployees", self.html)
        self.assertIn("unassignedEmployeesRows", self.html)

    def test_hr_and_system_admin_roles_are_separated_for_imports(self):
        self.assertIn('data.type==="org_units"&&!requireRole(user,["system_admin"])', self.worker)
        self.assertIn('data.type==="employees"&&!requireRole(user,["system_admin","hr_manager"])', self.worker)


if __name__ == "__main__":
    unittest.main(verbosity=2)
