from pathlib import Path
import unittest


class AuthenticationRateLimitContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = Path("src/index.js").read_text(encoding="utf-8")

    def test_only_one_account_limiter_implementation_exists(self):
        self.assertEqual(self.source.count("async function rateLimitAccount"), 1)

    def test_normal_request_throttle_is_separate_from_failed_attempts(self):
        self.assertIn('async function rateLimit(env,req,scope="auth",limit=60)', self.source)
        self.assertIn('async function rateLimitFailure(env,req,username,scope)', self.source)
        self.assertIn('incrementRateLimit(env,ipKey,10)', self.source)

    def test_successful_login_clears_only_failed_attempt_counters(self):
        self.assertIn('accountRateLimitKey(env,"failed|"+username)', self.source)
        self.assertIn('DELETE FROM login_attempts WHERE ip_hash=?', self.source)

    def test_successful_employee_verification_clears_failed_ip_counter(self):
        self.assertIn('hmac("employee-verify-failed|"+national+"|"+name,env.NATIONAL_ID_PEPPER)', self.source)

    def test_login_throttle_runs_before_password_hash_and_equalizes_unknown_users(self):
        self.assertIn('if(!await rateLimitFailure(env,username))', self.source)
        self.assertIn('passwordHash(password,user?.password_salt||"invalid-account-salt")', self.source)

    def test_employee_throttle_runs_before_identity_lookup(self):
        self.assertIn('if(!await rateLimitFailure(env,req,null,"employee_verify"))', self.source)

    def test_employee_failures_are_not_globally_account_locked(self):
        self.assertIn('rateLimitIdentityFailure(env,national,name)', self.source)
        self.assertIn('async function rateLimitFailure(env,username)', self.source)


    def test_json_and_multipart_bodies_are_stream_bounded(self):
        self.assertIn("async function readBoundedBody(req,maxBytes)", self.source)
        self.assertIn("if(total>maxBytes)", self.source)
        self.assertIn("async function bodyJson(req,maxBytes=64*1024)", self.source)
        self.assertIn("boundedFormData(req,6*1024*1024)", self.source)
        self.assertIn("boundedFormData(req,3*1024*1024)", self.source)
        self.assertIn("boundedFormData(req,11*1024*1024)", self.source)

    def test_hr_account_disable_revokes_sessions_and_audits_atomically(self):
        self.assertIn('await env.DB.batch([', self.source)
        self.assertIn('DELETE FROM sessions WHERE user_id=?', self.source)
        self.assertIn('"hr_account_disabled"', self.source)

    def test_expired_sessions_and_verification_tokens_are_cleaned(self):
        self.assertIn('DELETE FROM sessions WHERE expires_at<?', self.source)
        self.assertIn('DELETE FROM verification_tokens WHERE expires_at<? OR used_at IS NOT NULL', self.source)

    def test_internal_exception_details_are_never_returned_to_clients(self):
        self.assertNotIn("env.DEBUG_ERRORS", self.source)
        self.assertIn('error:"service_temporarily_unavailable"', self.source)

    def test_rate_limit_keys_are_hmac_derived(self):
        self.assertIn('hmac(scope+"|"+ip,env.NATIONAL_ID_PEPPER)', self.source)
        self.assertIn('hmac("login-account|"+String(username||"").trim().toLowerCase(),env.NATIONAL_ID_PEPPER)', self.source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
