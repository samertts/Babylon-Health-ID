from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class BadgePrintAndAdminPagesContractTests(unittest.TestCase):
    def test_print_layout_reserves_punch_margin_and_uses_large_qr(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("padding:10mm 2.5mm 2.5mm", source)
        self.assertIn("width:25mm!important;height:25mm!important", source)
        self.assertIn("id='badgeQr'", source)
        self.assertIn("/api/public/badge-status", source)
        self.assertIn("cdn.jsdelivr.net/npm/qrcodejs", source)

    def test_qr_payload_contains_badge_status_url_only(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn('verifyUrl.searchParams.set("number",row.badge_number)', source)
        self.assertNotIn("national_id", source[source.find("const verifyUrl="):source.find("const verifyUrl=") + 500])

    def test_admin_page_navigation_is_initialized_and_accessible(self):
        app = (ROOT / "public/app.js").read_text(encoding="utf-8")
        html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        self.assertIn("function initializeAdminPages()", app)
        self.assertIn('aria-current', app)
        self.assertIn('class="dashboard-nav"', html)
        self.assertIn(".admin-page[hidden]", html)

    def test_designs_have_front_and_back_preview_actions(self):
        app = (ROOT / "public/app.js").read_text(encoding="utf-8")
        html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        self.assertIn("data-preview-front", app)
        self.assertIn("data-preview-back", app)
        self.assertIn("مساحة علوية خالية 10 ملم", html)


if __name__ == "__main__":
    unittest.main()
