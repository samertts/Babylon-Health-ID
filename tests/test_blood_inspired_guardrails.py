"""Regression checks for Blood-inspired boundaries and high-risk authorization.

These checks intentionally preserve the current safe posture: delegated HR import
is not enabled until organization scoping is implemented and tested end-to-end.
"""
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]
SOURCE = (ROOT / "src" / "index.js").read_text(encoding="utf-8")


class BloodInspiredGuardrailTests(unittest.TestCase):
    def test_import_preview_is_system_admin_only_until_scoped_workflow_exists(self):
        route = SOURCE.split('if(path==="/api/hr/imports/preview"', 1)[1].split(
            'if(path==="/api/hr/imports"', 1
        )[0]
        self.assertIn('user.role!=="system_admin"', route)
        self.assertIn('hasPermission(env,user,"employees.write")', route)
        self.assertIn('hasPermission(env,user,"org.write")', route)

    def test_import_approval_is_system_admin_only_and_staged_only(self):
        route = SOURCE.split('const importApprove=', 1)[1].split(
            'if(path==="/api/hr/employees/unassigned"', 1
        )[0]
        self.assertIn('user.role!=="system_admin"', route)
        self.assertIn('batch.status!=="staged"', route)
        self.assertIn('batch.error_count>0', route)
        self.assertIn('WHERE id=? AND status=\'staged\'', route)

    def test_badge_replacement_requires_review_permission_and_reason(self):
        route = SOURCE.split('const replacementMatch=', 1)[1].split(
            'if(path==="/api/admin/', 1
        )[0]
        self.assertIn('hasPermission(env,user,"requests.review")', route)
        self.assertIn('reason.length<3', route)
        self.assertIn('replacement_request_already_exists', route)

    def test_badge_condition_changes_require_permission_and_audit(self):
        route = SOURCE.split('const conditionMatch=', 1)[1].split(
            'const replacementMatch=', 1
        )[0]
        self.assertIn('hasPermission(env,user,"badges.condition")', route)
        self.assertIn('INSERT INTO audit_logs', route)
        self.assertIn('replaced_badge_is_final', route)

    def test_private_data_is_not_returned_by_public_badge_verification(self):
        route = SOURCE.split('if(path==="/api/public/verify"', 1)
        if len(route) == 1:
            route = SOURCE.split('if(path==="/api/badges/verify"', 1)
        self.assertEqual(len(route), 2, "Public badge verification route must exist")
        segment = route[1].split('if(path===', 1)[0]
        self.assertNotRegex(segment, r"SELECT\s+.*(?:full_name|employee_number|national_id|phone_number|portrait_key)")

    def test_no_blood_runtime_dependency_is_added(self):
        package_files = [ROOT / "package.json", ROOT / "package-lock.json"]
        for path in package_files:
            if path.exists():
                self.assertNotIn('"blood"', path.read_text(encoding="utf-8").lower())

    def test_worker_does_not_keep_request_specific_mutable_module_state(self):
        # Guard against obvious module-scope maps/arrays that could leak data
        # between requests. Request-local collections inside handlers are allowed.
        prefix = SOURCE.split("export default", 1)[0]
        self.assertNotRegex(prefix, r"(?m)^\s*(?:const|let)\s+\w+\s*=\s*(?:new Map|new Set|\[\])")


if __name__ == "__main__":
    unittest.main(verbosity=2)
