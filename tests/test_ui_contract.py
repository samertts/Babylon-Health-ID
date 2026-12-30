from pathlib import Path
import unittest


class UserInterfaceContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = Path("public/index.html").read_text(encoding="utf-8")

    def test_arabic_rtl_document_and_accessible_main_landmark(self):
        self.assertIn('<html lang="ar" dir="rtl">', self.html)
        self.assertIn('href="#main-content"', self.html)
        self.assertIn('id="main-content"', self.html)

    def test_primary_navigation_targets_existing_sections(self):
        for selector in ('href="#verifyPanel"', 'href="#loginBox"', 'id="verifyPanel"', 'id="loginBox"'):
            with self.subTest(selector=selector):
                self.assertIn(selector, self.html)

    def test_responsive_and_reduced_motion_styles_exist(self):
        self.assertIn("@media(max-width:560px)", self.html)
        self.assertIn("prefers-reduced-motion:reduce", self.html)
        self.assertIn("min-height:46px", self.html)

    def test_keyboard_focus_is_visible(self):
        self.assertIn(":focus-visible", self.html)
        self.assertIn("outline-offset:2px", self.html)


    def test_mobile_admin_tables_have_header_derived_accessible_card_labels(self):
        app = (Path("public/app.js")).read_text(encoding="utf-8")
        self.assertIn("Mobile admin tables become labelled cards", self.html)
        self.assertIn("function initializeResponsiveAdminTables()", app)
        self.assertIn('cell.setAttribute("data-label",headers[index])', app)
        self.assertIn("new MutationObserver", app)
        self.assertIn("initializeResponsiveAdminTables();", app)

    def test_admin_data_loads_only_when_its_section_is_opened(self):
        app = (Path("public/app.js")).read_text(encoding="utf-8")
        self.assertIn("function loadAdminPageData(panelSelector,pageId)", app)
        self.assertIn("loadAdminPageData(panelSelector,selected.dataset.pageId)", app)
        self.assertIn('page.dataset.dataLoaded==="1"', app)
        self.assertNotIn('initializeAdminPages();loadStats();loadRequests();', app)
        self.assertIn('employeesSection:()=>{if(window.canReadEmployees){loadEmployees();loadEmployeeImports();}}', app)

    def test_release_application_hooks_are_preserved(self):
        required_ids = (
            "captureId", "takeId", "verify", "requestPanel", "submitRequest",
            "bootstrapAdmin", "login", "logout", "employeeRows", "statsCards",
            "requestRows", "designRows", "orgExcelFile", "orgExcelPreview",
            "approveOrgImport", "employeeImportHistory",
        )
        for element_id in required_ids:
            with self.subTest(element_id=element_id):
                self.assertIn(f'id="{element_id}"', self.html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
