import pathlib
import unittest


class AdminPortalUsabilityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = pathlib.Path("public/app.js").read_text(encoding="utf-8")
        cls.html = pathlib.Path("public/index.html").read_text(encoding="utf-8")

    def test_admin_table_search_has_accessible_result_feedback(self):
        self.assertIn('status.setAttribute("aria-live","polite")', self.app)
        self.assertIn("لا توجد نتائج مطابقة. جرّب كلمة بحث أخرى.", self.app)
        self.assertIn('visible+" من "+total+" "+itemLabel', self.app)

    def test_login_prevents_empty_and_duplicate_submission(self):
        self.assertIn('setButtonBusy(button,true,"جارٍ التحقق…")', self.app)
        self.assertIn('if(!name||!secret)', self.app)
        self.assertIn('event.key==="Enter"', self.app)

    def test_password_visibility_control_is_accessible(self):
        self.assertIn('toggle.setAttribute("aria-pressed","false")', self.app)
        self.assertIn('toggle.setAttribute("aria-controls","password")', self.app)
        self.assertIn(".password-toggle", self.html)

    def test_no_sensitive_login_data_is_persisted_by_new_ux(self):
        start = self.app.index("function initializeLoginExperience()")
        end = self.app.index("initializeLoginExperience();", start)
        block = self.app[start:end]
        self.assertNotIn("localStorage", block)
        self.assertNotIn("sessionStorage", block)


if __name__ == "__main__":
    unittest.main()
