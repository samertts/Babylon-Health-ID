from pathlib import Path
import unittest


class AuthenticationRateLimitContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")

    def test_pbkdf2_iterations_respect_cloudflare_workers_runtime_limit(self):
        self.assertIn("iterations:100000", self.source)
        self.assertNotIn("iterations:210000", self.source)

    def test_general_throttle_is_separate_from_failed_login_throttle(self):
        self.assertIn('async function rateLimit(env,req,scope="auth",limit=60)', self.source)
        self.assertIn('async function rateLimitFailure(env,username)', self.source)
        self.assertIn("async function incrementRateLimit(env,key,limit=10)", self.source)

    def test_successful_login_clears_only_failed_account_counter(self):
        self.assertIn('accountRateLimitKey(env,"failed|"+username)', self.source)
        self.assertIn('DELETE FROM login_attempts WHERE ip_hash=?', self.source)

    def test_unknown_user_uses_dummy_password_hash(self):
        self.assertIn('passwordHash(password,user?.password_salt||"invalid-account-salt")', self.source)

    def test_employee_verification_has_identity_failure_limit(self):
        self.assertIn("rateLimitIdentityFailure(env,national,name)", self.source)

    def test_json_body_is_stream_bounded(self):
        self.assertIn("async function readBoundedBody(req,maxBytes)", self.source)
        self.assertIn("if(total>maxBytes)", self.source)
        self.assertIn("async function bodyJson(req,maxBytes=64*1024)", self.source)

    def test_multipart_uploads_are_stream_bounded(self):
        self.assertIn("boundedFormData(req,6*1024*1024)", self.source)
        self.assertIn("boundedFormData(req,3*1024*1024)", self.source)
        self.assertIn("boundedFormData(req,21*1024*1024)", self.source)

    def test_successful_identity_verification_cleans_failure_counter(self):
        self.assertIn('hmac("employee-verify-failed|"+national+"|"+name,env.NATIONAL_ID_PEPPER)', self.source)

    def test_bootstrap_has_stricter_request_limit(self):
        self.assertIn('rateLimit(env,req,"bootstrap",5)', self.source)

    def test_expired_sessions_and_verification_tokens_are_cleaned(self):
        self.assertIn("DELETE FROM sessions WHERE expires_at<?", self.source)
        self.assertIn("DELETE FROM verification_tokens WHERE expires_at<? OR used_at IS NOT NULL", self.source)

    def test_authentication_errors_do_not_expose_password_or_user_lookup_details(self):
        self.assertIn('error:"invalid_credentials"', self.source)
        self.assertIn('error:"authentication_temporarily_unavailable"', self.source)

    def test_debug_errors_are_never_returned_to_clients(self):
        self.assertNotIn("env.DEBUG_ERRORS", self.source)
        self.assertIn('error:"service_temporarily_unavailable"', self.source)

    def test_logo_and_design_storage_failures_compensate_uploaded_objects(self):
        self.assertIn("old_logo_cleanup_failed", self.source)
        self.assertIn("await deletePrivateFile(env,frontKey)", self.source)
        self.assertIn("await deletePrivateFile(env,backKey)", self.source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
