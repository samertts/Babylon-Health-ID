"""Regression guards for administrative transaction and storage failure paths."""
from pathlib import Path
import unittest


class AdminWorkflowRegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = Path("src/index.js").read_text(encoding="utf-8")
        cls.app = Path("public/app.js").read_text(encoding="utf-8")
        cls.html = Path("public/index.html").read_text(encoding="utf-8")
        cls.worker = Path("public/sw.js").read_text(encoding="utf-8")

    def test_employee_mutations_commit_with_their_audit_events(self):
        self.assertIn('"employee_created","employee"', self.source)
        self.assertIn('"employee_updated","employee"', self.source)
        self.assertIn('"employee_reactivated":"employee_deactivated"', self.source)
        self.assertIn('env.DB.batch([', self.source)

    def test_badge_review_and_design_approval_are_audited_in_the_mutation_batch(self):
        self.assertIn('"badge_request_"+data.status', self.source)
        self.assertIn('"badge_design_approved"', self.source)
        self.assertIn('WHERE id=? AND status=\'pending\'', self.source)

    def test_failed_logo_and_design_database_writes_compensate_uploaded_objects(self):
        self.assertIn('logo_orphan_cleanup_failed', self.source)
        self.assertIn('design_orphan_cleanup_failed', self.source)
        self.assertIn('await deletePrivateFile(env,key)', self.source)
        self.assertIn('previous_logo_cleanup_failed', self.source)

    def test_employee_cannot_open_duplicate_pending_or_approved_badge_requests(self):
        self.assertIn("NOT EXISTS(SELECT 1 FROM badge_requests r WHERE r.employee_id=v.employee_id AND r.status IN ('pending','approved'))", self.source)
        self.assertIn('active_badge_request_exists', self.app)
        self.assertIn('badge_request_submitted', self.source)

    def test_verification_token_is_consumed_only_after_request_creation(self):
        self.assertIn('employee_id IN (SELECT employee_id FROM badge_requests WHERE id=?)', self.source)

    def test_inactive_employees_cannot_be_approved_or_printed(self):
        self.assertIn("AND employee_id IN (SELECT id FROM employees WHERE active=1)", self.source)
        self.assertIn('if(!existing.active) return json({error:"employee_inactive"},409);', self.source)
        self.assertIn('if(!row.employee_active) return json({error:"employee_inactive"},409);', self.source)

    def test_review_and_print_audits_are_written_only_for_state_transitions(self):
        self.assertGreaterEqual(self.source.count("WHERE changes()>0"), 2)
        self.assertIn("NOT EXISTS(SELECT 1 FROM audit_logs WHERE action='badge_printed' AND entity_id=?)", self.source)

    def test_hr_accounts_can_be_reactivated_and_the_action_is_audited(self):
        self.assertIn("enable$/i)", self.source)
        self.assertIn('"hr_account_reactivated"', self.source)
        self.assertIn('data-enable-hr', self.app)

    def test_org_parent_selector_is_filtered_by_unit_kind(self):
        self.assertIn('parentKinds={sector:[],division:["sector"],center:["sector","division"],unit:["division","center"]}', self.app)
        self.assertIn('$("#parentUnit").required=kind!=="sector"', self.app)
        self.assertIn('id="orgUnitRows"', self.html)

    def test_api_database_failures_are_not_misreported_as_duplicate_employee(self):
        self.assertIn('if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"duplicate_employee_or_invalid_unit"},409);', self.source)
        self.assertIn('throw e;', self.source)

    def test_static_shell_uses_network_first_to_avoid_stale_admin_code(self):
        self.assertIn('babylon-health-id-shell-v2', self.worker)
        self.assertIn('event.respondWith(fetch(request)', self.worker)
        self.assertIn('caches.match(request)', self.worker)

    def test_print_page_uses_external_script_allowed_by_csp(self):
        self.assertIn("script src='/print.js' defer", self.source)
        self.assertNotIn("onclick='window.print()'", self.source)
        self.assertNotIn("document.getElementById('markPrinted').onclick", self.source)
        print_script = Path("public/print.js").read_text(encoding="utf-8")
        self.assertIn('printButton.addEventListener("click"', print_script)
        self.assertIn('markButton.addEventListener("click"', print_script)
        self.assertIn("script-src 'self'", self.source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
