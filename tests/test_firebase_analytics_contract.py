from pathlib import Path
import unittest


class FirebaseAnalyticsContractTests(unittest.TestCase):
    def test_analytics_is_loaded_only_as_a_consent_gated_dynamic_module(self):
        app = Path("public/app.js").read_text(encoding="utf-8")
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        self.assertIn('import("/analytics.js")', app)
        self.assertIn('localStorage.getItem(CONSENT_KEY)', analytics)
        self.assertIn('consent !== "denied"', analytics)
        self.assertIn('if (consent === "granted")', analytics)

    def test_firebase_consent_uses_the_documented_single_argument_api(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        self.assertIn("setConsentFn(grantedConsent)", analytics)
        self.assertNotIn("setConsentFn(analyticsInstance,", analytics)
        self.assertIn('analytics_storage: "granted"', analytics)
        self.assertIn('ad_storage: "denied"', analytics)
        self.assertIn('ad_user_data: "denied"', analytics)
        self.assertIn('ad_personalization: "denied"', analytics)

    def test_analytics_measurement_id_is_optional_for_push_readiness(self):
        worker = Path("src/index.js").read_text(encoding="utf-8")
        self.assertIn('measurementId:env.FIREBASE_MEASUREMENT_ID||""', worker)
        self.assertIn('firebaseRequired=["apiKey","projectId","messagingSenderId","appId"]', worker)
        self.assertIn('!!env.FIREBASE_VAPID_KEY', worker)

    def test_content_security_policy_allows_only_required_analytics_hosts(self):
        worker = Path("src/index.js").read_text(encoding="utf-8")
        self.assertIn("babylon-health-id-shell-v5", Path("public/sw.js").read_text(encoding="utf-8"))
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

    def test_analytics_consent_can_be_withdrawn_and_changed_later(self):
        analytics = Path("public/analytics.js").read_text(encoding="utf-8")
        self.assertIn('id = "analyticsPrivacySettings"', analytics)
        self.assertIn("setAnalyticsCollectionEnabled", analytics)
        self.assertIn("initializeAnalytics(app, { config: { send_page_view: false } })", analytics)
        self.assertIn("logEventFn(analyticsInstance, \"page_view\"", analytics)
        self.assertIn('setStoredConsent("denied")', analytics)
        self.assertIn("سحب الموافقة وإيقاف التحليلات", analytics)


if __name__ == "__main__":
    unittest.main(verbosity=2)
