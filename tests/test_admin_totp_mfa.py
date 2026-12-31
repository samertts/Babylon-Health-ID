from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class AdminTotpMfaContractTests(unittest.TestCase):
    def test_privileged_accounts_are_challenged_and_unenrolled_accounts_are_gated(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn('["system_admin","hr_manager"].includes(user.role)&&Number(user.mfa_enabled)===1', source)
        self.assertIn('path==="/api/auth/mfa/verify"', source)
        self.assertIn('mfa_enrollment_required', source)
        self.assertIn('mfaSetupAllowed', source)
        self.assertIn('u.mfa_enabled', source)

    def test_totp_secret_is_encrypted_and_audited(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn('ADMIN_MFA_ENCRYPTION_KEY', source)
        self.assertIn('encryptAdminMfaSecret(env,secret)', source)
        self.assertIn('decryptAdminMfaSecret(env,row.mfa_secret_iv,row.mfa_secret_ciphertext)', source)
        self.assertIn('mfa_enrollment_started', source)
        self.assertIn('mfa_enabled', source)

    def test_mfa_migration_creates_encrypted_secret_and_challenge_schema(self):
        migration = (ROOT / "migrations/0016_admin_totp_mfa.sql").read_text(encoding="utf-8")
        self.assertIn("mfa_secret_ciphertext", migration)
        self.assertIn("mfa_secret_iv", migration)
        self.assertIn("mfa_enabled INTEGER NOT NULL DEFAULT 0", migration)
        self.assertIn("CREATE TABLE auth_mfa_challenges", migration)
        self.assertIn("CREATE TABLE user_mfa_recovery_codes", migration)
        self.assertIn("code_hash TEXT NOT NULL UNIQUE", migration)


if __name__ == "__main__":
    unittest.main()
