from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class FirebaseAndPushSecurityContractTests(unittest.TestCase):
    def test_push_token_encryption_is_versioned_and_legacy_compatible(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        migration = (ROOT / "migrations/0015_push_token_key_version.sql").read_text(encoding="utf-8")
        self.assertIn('function pushEncryptionVersion(env)', source)
        self.assertIn('PUSH_TOKEN_ENCRYPTION_KEY_"+version.toUpperCase()', source)
        self.assertIn('token_key_version=excluded.token_key_version', source)
        self.assertIn('row.token_key_version||"legacy"', source)
        self.assertIn('token_key_version TEXT NOT NULL DEFAULT \'legacy\'', migration)
        self.assertIn('if(user.role!=="system_admin")', source)
        self.assertIn('/api/admin/security/push-token-rotation', source)
        self.assertIn('LIMIT 50', source)
        self.assertIn('push_token_key_rotation_batch', source)

    def test_employee_push_self_test_requires_fresh_employee_verification(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        app = (ROOT / "public/app.js").read_text(encoding="utf-8")
        html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        self.assertIn('/api/employee/push/test', source)
        self.assertIn('verification_expired', source)
        self.assertIn('no_active_push_device', source)
        self.assertIn('api("/api/employee/push/test"', app)
        self.assertIn('id="testPush"', html)
        self.assertIn('sendBadgePush(env,verified.employee_id,"push.test"', source)

    def test_preview_config_does_not_report_enabled_without_complete_firebase_and_sender(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn('const firebaseRequired=["apiKey","projectId","messagingSenderId","appId"]', source)
        self.assertIn("const enabled=pushReady&&serviceAccountReady&&tokenEncryptionReady", source)
        self.assertIn("function fcmServiceAccountReady(env)", source)
        self.assertIn("service_account:serviceAccountReady", source)


if __name__ == "__main__":
    unittest.main()
