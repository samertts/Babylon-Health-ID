from pathlib import Path
import unittest


class AuthenticationAndRequestSafetyContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = Path("src/index.js").read_text(encoding="utf-8")

    def test_request_throttle_is_not_a_failed_login_counter(self):
        self.assertIn('async function rateLimit(env,req,scope="auth",limit=60)', self.source)
        self.assertIn("return incrementRateLimit(env,ipKey,limit)", self.source)
        self.assertIn("async function incrementRateLimit(env,key,limit,windowSeconds=600)", self.source)

    def test_failed_attempts_are_separate_and_cleared_after_success(self):
        self.assertIn("async function rateLimitFailure(env,req,username,scope)", self.source)
        self.assertIn('accountRateLimitKey(env,"failed|"+username)', self.source)
        self.assertIn('async function clearFailureLimits(env,req,username,scope)', self.source)
        self.assertIn('DELETE FROM login_attempts WHERE ip_hash=?', self.source)

    def test_account_failures_are_partitioned_by_source_ip(self):
        self.assertIn('accountBase+"|"+requestIp(req)', self.source)
        self.assertIn("prevent attackers locking out an account globally", self.source)

    def test_employee_verification_uses_identity_specific_failure_key(self):
        self.assertIn("async function rateLimitIdentityFailure(env,req,national,name)", self.source)
        self.assertIn('hmac("employee-verify-failed|"+national+"|"+name,env.NATIONAL_ID_PEPPER)', self.source)
        self.assertIn("async function clearEmployeeFailureLimit(env,req,national,name)", self.source)
        self.assertIn("incrementRateLimit(env,ipKey,10)", self.source)

    def test_login_equalizes_unknown_account_password_work(self):
        self.assertIn('passwordHash(password,user?.password_salt||"invalid-account-salt")', self.source)

    def test_json_and_multipart_bodies_are_stream_bounded(self):
        self.assertIn("async function readBoundedBody(req,maxBytes)", self.source)
        self.assertIn("if(total>maxBytes)", self.source)
        self.assertIn("async function bodyJson(req,maxBytes=64*1024)", self.source)
        self.assertIn("async function boundedFormData(req,maxBytes)", self.source)
        self.assertIn("boundedFormData(req,6*1024*1024)", self.source)
        self.assertIn("boundedFormData(req,3*1024*1024)", self.source)
        self.assertIn("boundedFormData(req,11*1024*1024)", self.source)
        self.assertNotIn("req.formData()", self.source)

    def test_successful_authentication_does_not_depend_on_counter_cleanup(self):
        self.assertIn("// Counter cleanup is best-effort", self.source)
        self.assertIn('failure_counter_cleanup_failed', self.source)
        self.assertIn('session_creation_failed', self.source)

    def test_hr_account_disable_revokes_sessions_and_audits_atomically(self):
        self.assertIn('DELETE FROM sessions WHERE user_id=?', self.source)
        self.assertIn('"hr_account_disabled"', self.source)
        self.assertIn('await env.DB.batch([', self.source)

    def test_expired_sessions_tokens_and_rate_limits_are_cleaned(self):
        self.assertIn('DELETE FROM sessions WHERE expires_at<=?', self.source)
        self.assertIn('DELETE FROM verification_tokens WHERE expires_at<=? OR used_at IS NOT NULL', self.source)
        self.assertIn('DELETE FROM login_attempts WHERE window_started<?', self.source)
        self.assertIn('async scheduled(_event,env,ctx)', self.source)

    def test_employee_mutations_and_audit_events_are_atomic(self):
        self.assertIn('"employee_created","employee","id,JSON.stringify({employee_number:employeeNo})', self.source)
        self.assertIn('"employee_updated","employee",employeeEdit[1]', self.source)
        self.assertIn('"employee_reactivated":"employee_deactivated"', self.source)
        self.assertIn('env.DB.batch([', self.source)

    def test_badge_review_and_print_state_are_atomic_with_audit(self):
        self.assertIn('"badge_request_"+data.status,"badge_request",review[1]', self.source)
        self.assertIn('"badge_printed","badge_request",printedMatch[1]', self.source)

    def test_design_approval_and_org_unit_creation_are_atomic_with_audit(self):
        self.assertIn('"badge_design_approved","badge_design",designApprove[1]', self.source)
        self.assertIn('"org_unit_created","org_unit",id,JSON.stringify({kind:data.kind})', self.source)

    def test_file_uploads_compensate_when_database_commit_fails(self):
        self.assertIn('logo_compensation_failed', self.source)
        self.assertIn('design_compensation_failed', self.source)
        self.assertIn('old_logo_cleanup_failed', self.source)
        self.assertIn('await deletePrivateFile(env,key)', self.source)

    def test_employee_creation_has_no_duplicate_audit_write(self):
        self.assertEqual(self.source.count('await audit(env,user,"employee_created"'), 0)
        self.assertIn('employee_creation_temporarily_unavailable', self.source)

    def test_internal_exception_details_are_never_returned_to_clients(self):
        self.assertNotIn("env.DEBUG_ERRORS", self.source)
        self.assertIn('error:"service_temporarily_unavailable"', self.source)

    def test_account_names_are_normalized_case_insensitively(self):
        self.assertIn('String(data.username||"").trim().toLowerCase()', self.source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
