from pathlib import Path
import unittest


class PushLifecycleHardeningTests(unittest.TestCase):
    def test_pwa_install_prompt_is_captured_without_loading_firebase_push_module(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        self.assertIn('addEventListener("beforeinstallprompt"', app)
        self.assertIn('addEventListener("appinstalled"', app)
        self.assertIn("Reflect.apply(promptEvent.prompt,promptEvent,[])", app)
        self.assertIn("button.hidden=true", app)
        self.assertIn("babylon-health-id-shell-v5", Path("public/sw.js").read_text(encoding="utf-8"))
        self.assertNotIn("window.BadgePush.install()", app)
        push = Path("public/push.js").read_text(encoding="utf-8")
        self.assertNotIn('addEventListener("beforeinstallprompt"', push)
        self.assertNotIn("async function install()", push)

    def test_existing_push_permission_restores_foreground_listener_after_reload(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        push = Path("public/push.js").read_text(encoding="utf-8")
        self.assertIn('Notification.permission === "granted"', app)
        self.assertIn('pushModulePromise=import("/push.js")', app)
        self.assertIn("onMessage(messaging", push)
        self.assertIn("registration.showNotification", push)
        self.assertNotIn("new Notification(", push)

    def test_fcm_device_cap_is_enforced_atomically_with_insert(self):
        worker = Path("src/index.js").read_text(encoding="utf-8")
        route = worker.split('if(path==="/api/employee/push/register"', 1)[1].split(
            'if(path==="/api/employee/push/unregister"', 1
        )[0]
        self.assertIn("INSERT INTO badge_push_subscriptions", route)
        self.assertIn("SELECT COUNT(*) FROM badge_push_subscriptions active", route)
        self.assertIn("ON CONFLICT(token_hash) DO UPDATE", route)
        self.assertNotIn("const count=await env.DB.prepare", route)

    def test_notification_click_rejects_cross_origin_targets(self):
        worker = Path("public/sw.js").read_text(encoding="utf-8")
        self.assertIn("requestedTarget.origin === self.location.origin", worker)
        self.assertIn('self.location.origin + "/"', worker)

    def test_web_push_registration_refreshes_after_verified_session_and_resume(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        push = Path("public/push.js").read_text(encoding="utf-8")
        self.assertIn("async function refresh(verificationToken)", push)
        self.assertIn('Notification.permission !== "granted"', push)
        self.assertIn("window.BadgePush = { enable, disable, refresh, getRegistration }", push)
        self.assertIn('document.addEventListener("visibilitychange"', app)
        self.assertIn('window.BadgePush?.refresh(verifiedToken)', app)

    def test_device_revocation_requires_fresh_employee_verification(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        push = Path("public/push.js").read_text(encoding="utf-8")
        worker = Path("src/index.js").read_text(encoding="utf-8")
        self.assertIn("BadgePush.disable(verifiedToken)", app)
        self.assertIn("async function disable(verificationToken)", push)
        self.assertIn("verification_token: verificationToken", push)
        self.assertIn('data?.verification_token||""', worker)
        self.assertIn("WHERE token_hash=? AND employee_id=?", worker)


if __name__ == "__main__":
    unittest.main(verbosity=2)
