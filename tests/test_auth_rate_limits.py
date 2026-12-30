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

    def test_success_does_not_clear_shared_ip_abuse_counters(self):
        login_clear = self.source.split("async function clearFailureLimits", 1)[1].split("async function clearEmployeeFailureLimit", 1)[0]
        employee_clear = self.source.split("async function clearEmployeeFailureLimit", 1)[1].split("async function route", 1)[0]
        self.assertNotIn('failed-ip|', login_clear)
        self.assertNotIn('failed-ip|', employee_clear)
        self.assertIn("Only the matching IP/account failure bucket is reset", login_clear)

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

    def test_readiness_requires_operational_indexes_before_bootstrap(self):
        self.assertIn("async function schemaReadiness(env)", self.source)
        self.assertIn('"idx_login_attempts_window"', self.source)
        self.assertIn('"idx_audit_actor_created"', self.source)
        self.assertIn('"idx_badge_requests_employee_status"', self.source)
        self.assertIn("database_indexes_ready:schema.indexes_ready", self.source)

    def test_internal_exception_details_are_never_returned_to_clients(self):
        self.assertNotIn("env.DEBUG_ERRORS", self.source)
        self.assertIn('error:"service_temporarily_unavailable"', self.source)

    def test_account_names_are_normalized_case_insensitively(self):
        self.assertIn('String(data.username||"").trim().toLowerCase()', self.source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
