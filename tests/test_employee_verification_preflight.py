from pathlib import Path
import unittest


class EmployeeVerificationPreflightTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")
        cls.app = Path("public/app.js").read_text(encoding="utf-8")
        cls.html = Path("public/index.html").read_text(encoding="utf-8")

    def test_verification_allows_inbox_access_with_pending_or_active_badge(self):
        route = self.worker.split('if(path==="/api/employee/verify"', 1)[1].split(
            'if(path==="/api/employee/notifications"', 1
        )[0]
        self.assertLess(route.index("pendingRequest"), route.index("const token=randomToken()"))
        self.assertLess(route.index("activeBadge"), route.index("const token=randomToken()"))
        self.assertIn("workflow:{pending_request:!!pendingRequest,active_badge:!!activeBadge", route)
        self.assertNotIn('json({error:"request_already_pending"},409)', route)
        self.assertNotIn('json({error:"active_badge_already_exists"},409)', route)
        self.assertIn("baghdadToday()", route)

    def test_submit_conflict_clears_token_and_returns_to_verification(self):
        self.assertIn('$("#requestPanel").hidden=true;$("#verifyPanel").hidden=false;', self.app)
        self.assertIn("window.badgeVerificationToken=null", self.app)

    def test_mobile_and_desktop_mode_tablet_layouts_use_one_column(self):
        self.assertIn("@media(max-width:1024px)", self.html)
        self.assertIn(".public-layout{grid-template-columns:minmax(0,1fr)", self.html)
        self.assertIn("width:100%;max-width:none;min-width:0", self.html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
