import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class FreeTierUxContractTests(unittest.TestCase):
    def test_accessibility_skip_link_and_main_landmark(self):
        html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        self.assertIn('id="skipToMain"', html)
        self.assertIn('href="#mainContent"', html)
        self.assertIn('id="mainContent"', html)
        self.assertIn('href="/ux.css"', html)

    def test_connection_notice_is_event_driven_and_non_persistent(self):
        app = (ROOT / "public/app.js").read_text(encoding="utf-8")
        self.assertIn('addEventListener("online",render)', app)
        self.assertIn('addEventListener("offline",render)', app)
        self.assertIn('id="connectionStatus"', app)
        self.assertNotIn('localStorage.setItem("connectionStatus"', app)

    def test_private_api_is_not_cached(self):
        sw = (ROOT / "public/sw.js").read_text(encoding="utf-8")
        self.assertIn('if (url.pathname.startsWith("/api/")) return;', sw)

    def test_free_tier_governance_is_documented(self):
        doc = (ROOT / "docs/UX-FREE-TIER-OPERATIONS.md").read_text(encoding="utf-8")
        for term in ("system of record", "overage", "national ID", "Release blockers"):
            self.assertIn(term, doc)

if __name__ == "__main__":
    unittest.main()
