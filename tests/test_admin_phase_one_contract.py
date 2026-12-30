from pathlib import Path
import unittest


class AdminPhaseOneContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")
        cls.client = Path("public/app.js").read_text(encoding="utf-8")
        cls.html = Path("public/index.html").read_text(encoding="utf-8")

    def test_org_unit_mutations_are_system_admin_only(self):
        self.assertIn('orgUnitRoute&&method==="PUT"', self.worker)
        self.assertIn('deactivateOrg&&method==="POST"', self.worker)
        self.assertIn('requireRole(user,["system_admin"])', self.worker)
        self.assertIn("org_unit_cycle_not_allowed", self.worker)
        self.assertIn("active_child_units_exist", self.worker)
        self.assertIn("active_employees_assigned", self.worker)

    def test_org_unit_mutations_are_audited(self):
        self.assertIn('"org_unit_updated"', self.worker)
        self.assertIn('"org_unit_deactivated"', self.worker)

    def test_org_unit_admin_ui_has_edit_and_disable(self):
        self.assertIn('data-org-edit=', self.client)
        self.assertIn('data-org-disable=', self.client)
        self.assertIn('cancelOrgEdit', self.client)
        self.assertIn('orgEditId', self.html)

    def test_admin_phase_one_dashboard_controls_exist(self):
        for item in ["metricRequests", "metricPending", "metricUnits", "metricHrUsers"]:
            self.assertIn(item, self.html)
        self.assertIn('requestFilter', self.html)
        self.assertIn('auditSearch', self.html)
        self.assertIn('data-enable-hr=', self.client)

    def test_org_hierarchy_excel_import_uses_staged_server_validation(self):
        self.assertIn('path==="/api/hr/imports/preview"&&method==="POST"', self.worker)
        self.assertIn('data.type==="org_units"&&!requireRole(user,["system_admin"])', self.worker)
        self.assertIn('parent_reference_missing_or_not_before_child', self.worker)
        self.assertIn('orgExcelFile', self.client)
        self.assertIn('applyOrgExcel', self.client)

    def test_system_settings_are_validated_and_audited(self):
        self.assertIn('path==="/api/admin/settings"&&method==="PUT"', self.worker)
        self.assertIn('"system_setting_updated"', self.worker)
        self.assertIn('saveAdminSettings', self.client)
        self.assertIn('settingsStatus', self.html)

    def test_design_deactivation_and_hr_password_reset_are_protected(self):
        self.assertIn('designDeactivate&&method==="POST"', self.worker)
        self.assertIn('resetHr&&method==="POST"', self.worker)
        self.assertIn('"hr_password_reset"', self.worker)
        self.assertIn('data-reset-hr=', self.client)

    def test_rejection_reason_enforced_on_server(self):
        self.assertIn("rejection_reason_required", self.worker)
        self.assertIn("note.length<5", self.worker)


if __name__ == "__main__":
    unittest.main(verbosity=2)
