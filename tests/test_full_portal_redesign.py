from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class FullPortalRedesignTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        cls.app = (ROOT / "public/app.js").read_text(encoding="utf-8")

    def test_admin_workspace_has_home_and_existing_page_routes(self):
        for route in ("homeSection", "statsSection", "usersSection", "auditSection",
                      "hrAccountsSection", "orgSection", "brandingSection",
                      "designsSection", "requestsSection"):
            with self.subTest(route=route):
                self.assertIn(f'href="#{route}"', self.html)
                self.assertIn(f'id="{route}"', self.html)

    def test_workspace_tiles_have_real_navigation_targets(self):
        self.assertIn('class="workspace-grid"', self.html)
        self.assertIn('class="workspace-tile"', self.html)
        self.assertIn('querySelectorAll(".workspace-tile[href^=\'#\']")', self.app)

    def test_assistant_is_accessible_and_has_safe_local_disclosure(self):
        for marker in ('id="assistantLauncher"', 'id="assistantDialog"',
                       'aria-haspopup="dialog"', 'aria-modal="false"',
                       'id="assistantMessages"', 'id="assistantInput"'):
            with self.subTest(marker=marker):
                self.assertIn(marker, self.html)
        self.assertIn("function initializePlatformAssistant()", self.app)
        self.assertIn("لا يوجد حالياً مزود نموذج ذكاء اصطناعي موصول", self.app)
        self.assertIn("لا يرسل بيانات الموظفين إلى خدمات ذكاء اصطناعي خارجية", self.html)

    def test_assistant_does_not_send_queries_to_remote_services(self):
        start = self.app.index("function initializePlatformAssistant()")
        block = self.app[start:]
        self.assertNotIn("fetch(", block)
        self.assertNotIn("localStorage", block)
        self.assertNotIn("sessionStorage", block)

    def test_assistant_is_a_persistent_circular_floating_launcher(self):
        self.assertIn('aria-label="فتح المساعد الذكي"', self.html)
        self.assertIn("position:fixed", self.html)
        self.assertIn("z-index:9999", self.html)
        self.assertIn("width:58px;height:58px", self.html)
        self.assertIn("pointer-events:none", self.html)

    def test_assistant_uses_current_page_context_for_guidance(self):
        self.assertIn("function currentPage()", self.app)
        self.assertIn("سياق الصفحة الحالية:", self.app)
        self.assertIn("أنت الآن في صفحة "+'"+page.label+"', self.app)
        self.assertIn("ماذا يمكنني أن أفعل هنا؟", self.app)

    def test_assistant_keyboard_shortcut_and_escape_are_supported(self):
        self.assertIn('event.key.toLowerCase()==="k"', self.app)
        self.assertIn('event.key==="Escape"', self.app)

    def test_workspace_responsive_styles_and_reduced_motion_contract_remain(self):
        self.assertIn(".workspace-grid", self.html)
        self.assertIn("@media(max-width:420px)", self.html)
        self.assertIn("prefers-reduced-motion:reduce", self.html)

    def test_assistant_prefers_specific_intents_over_overlapping_keywords(self):
        start = self.app.index("const routes=[")
        end = self.app.index("\\n ];", start)
        routes = self.app[start:end]
        self.assertLess(routes.index('id:"importSection"'), routes.index('id:"employeesSection"'))
        self.assertLess(routes.index('id:"requestsSection"'), routes.index('id:"designsSection"'))
        self.assertLess(routes.index('id:"hrAccountsSection"'), routes.index('id:"usersSection"'))


if __name__ == "__main__":
    unittest.main(verbosity=2)
