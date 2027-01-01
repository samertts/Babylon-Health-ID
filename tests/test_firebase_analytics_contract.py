from pathlib import Path
import unittest


class FirebaseAnalyticsContractTests(unittest.TestCase):
    def test_analytics_starts_by_owner_authorization_without_opt_in_prompt(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        self.assertIn('return "owner-authorized"', analytics)
        self.assertIn('if (getPreference() === "disabled") return', analytics)
        self.assertIn('if (await startAnalytics()) setPreference("owner-authorized")', analytics)
        self.assertNotIn("buildConsentPanel()", analytics)
        self.assertNotIn("setConsentFn", analytics)

    def test_analytics_has_persistent_browser_level_opt_out(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        self.assertIn('id = "analyticsPrivacySettings"', analytics)
        self.assertIn('setPreference("disabled")', analytics)
        self.assertIn("setAnalyticsCollectionEnabled", analytics)
        self.assertIn("إيقاف التحليلات", analytics)
        self.assertIn("تفعيل التحليلات", analytics)
        self.assertIn("enabled = false", analytics)
        self.assertIn("enabled = true", analytics)
        self.assertIn('toggle.textContent = "تفعيل التحليلات"', analytics)
        self.assertIn('toggle.textContent = "إيقاف التحليلات"', analytics)

    def test_analytics_page_paths_are_allowlisted_and_non_identifying(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        self.assertIn("function safePagePath()", analytics)
        self.assertIn('return "/other"', analytics)
        self.assertIn('page_title: "Al-Hashimiyah Health Sector ID"', analytics)
        self.assertIn("page_location: location.origin + path", analytics)
        self.assertNotIn("location.href", analytics)
        self.assertNotIn("location.search", analytics)
        self.assertNotIn("location.hash", analytics)

    def test_analytics_measurement_id_is_optional_for_push_readiness(self):
        worker = Path("src/index.js").read_text(encoding="utf-8")
        self.assertIn('measurementId:env.FIREBASE_MEASUREMENT_ID||""', worker)
        self.assertIn('firebaseRequired=["apiKey","projectId","messagingSenderId","appId"]', worker)
        self.assertIn('!!env.FIREBASE_VAPID_KEY', worker)

    def test_content_security_policy_allows_only_required_analytics_hosts(self):
        worker = Path("src/index.js").read_text(encoding="utf-8")
        self.assertIn("babylon-health-id-shell-v6", Path("public/sw.js").read_text(encoding="utf-8"))
        self.assertIn("https://www.googletagmanager.com", worker)
        self.assertIn("https://www.google-analytics.com", worker)
        self.assertIn("https://region1.google-analytics.com", worker)
        self.assertIn("https://analytics.google.com", worker)
        self.assertIn("https://firebase.googleapis.com", worker)

    def test_firebase_config_is_available_for_analytics_without_vapid_push(self):
        worker = Path("src/index.js").read_text(encoding="utf-8")
        self.assertIn("const firebaseReady=", worker)
        self.assertIn("const pushReady=firebaseReady&&!!env.FIREBASE_VAPID_KEY", worker)
        self.assertIn("firebase:firebaseReady?firebase:null", worker)

    def test_firebase_sdk_version_is_pinned_consistently_to_current_stable(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        push = Path("public/push.js").read_text(encoding="utf-8")
        self.assertIn("firebasejs/13.5.1/firebase-app.js", analytics)
        self.assertIn("firebasejs/13.5.1/firebase-analytics.js", analytics)
        self.assertIn("firebasejs/13.5.1/firebase-app.js", push)
        self.assertIn("firebasejs/13.5.1/firebase-messaging.js", push)
        self.assertNotIn("firebasejs/13.0.0/", analytics + push)

    def test_analytics_and_messaging_share_one_default_firebase_app(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        push = Path("public/push.js").read_text(encoding="utf-8")
        self.assertIn("getApps().length ? getApps()[0] : initializeApp(payload.firebase)", analytics)
        self.assertIn('import { initializeApp, getApps }', push)
        self.assertIn('candidate.name === "[DEFAULT]"', push)
        self.assertIn("if (raced) return raced", push)

    def test_analytics_failure_never_blocks_portal_and_never_sends_raw_route(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        self.assertIn("Analytics failure must never block the portal", analytics)
        self.assertIn("send_page_view: false", analytics)
        self.assertIn('logEventFn(analyticsInstance, "page_view"', analytics)
        self.assertIn('return "/other"', analytics)

    def test_portal_loads_analytics_module_without_blocking_app_startup(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        self.assertIn('import("/analytics.js").catch(() => {})', app)
        self.assertIn("Owner-authorized aggregate Firebase Analytics", app)


if __name__ == "__main__":
    unittest.main(verbosity=2)
