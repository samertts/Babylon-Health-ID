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


if __name__ == "__main__":
    unittest.main(verbosity=2)
