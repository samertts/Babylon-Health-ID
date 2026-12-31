from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class BadgePrintAndAdminPagesContractTests(unittest.TestCase):
    def test_print_layout_reserves_punch_margin_and_uses_large_qr(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("padding:10mm 2mm 1.5mm", source)
        self.assertIn(".punch-safe{position:absolute;z-index:1;top:0;left:0;width:100%;height:10mm;background:#fff}", source)
        self.assertIn("width:25mm!important;height:25mm!important", source)
        self.assertIn("id='badgeQr'", source)
        self.assertIn("/api/public/badge-status", source)
        self.assertIn("/vendor/qrcode.min.js", source)
        self.assertIn("باج تعريفي", source)
        self.assertIn("صالح لغاية", source)
        self.assertIn('if(!row.badge_number) return json({error:"badge_number_not_assigned"},409)', source)
        self.assertIn('if(row.badge_condition!=="active") return json({error:"badge_not_active"},409)', source)
        self.assertIn('timeZone:"Asia/Baghdad"', source)
        status_start = source.index('if(path==="/api/public/badge-status"&&method==="GET")')
        status_end = source.index('if(path==="/api/employee/verify"&&method==="POST")', status_start)
        status_route = source[status_start:status_end]
        self.assertIn('timeZone:"Asia/Baghdad"', status_route)
        self.assertNotIn('new Date().toISOString().slice(0,10)', status_route)
        self.assertIn('if(String(row.valid_until||"")<todayIraq) return json({error:"badge_expired"},409)', source)
        self.assertIn("const unitLabels={sector:", source)
        self.assertIn('division:"الشعبة"', source)
        self.assertIn('center:"المركز الصحي"', source)
        self.assertIn('unit:"الوحدة"', source)
        self.assertIn("const validUntil=", source)
        self.assertIn("const workplaceText=", source)
        self.assertIn('filter(item=>item.kind!=="sector")', source)
        self.assertIn('esc(workplaceText)', source)
        self.assertIn("محل العمل", source)
        self.assertIn("class='workplace'", source)

    def test_badge_request_and_print_require_official_branding(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        request_start = source.index('if(path==="/api/employee/request"&&method==="POST")')
        request_end = source.index('if(path==="/api/hr/employees"&&method==="POST")', request_start)
        request_route = source[request_start:request_end]
        print_start = source.index('if(cardMatch&&method==="GET")')
        print_end = source.index('const designFile=', print_start)
        print_route = source[print_start:print_end]
        for route in (request_route, print_route):
            self.assertIn("approved_design_required", route)
            self.assertIn("official_logo_required", route)
            self.assertIn("official_logo_file_missing", route)

    def test_printers_can_read_approved_design_assets_without_draft_access(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn('const canReadAll=await hasPermission(env,user,"designs.read")', source)
        self.assertIn('const canPrint=await hasPermission(env,user,"requests.print")', source)
        self.assertIn("if(!canReadAll&&!canPrint)", source)
        self.assertIn("if(!row||(!canReadAll&&!row.approved))", source)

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
        self.assertIn("function initializePanelPages(panelSelector)", app)
        self.assertIn('initializePanelPages("#hrPanel")', app)
        self.assertIn('href="#importSection"', html)
        self.assertIn('href="#directorySection"', html)
        self.assertIn("panel._activatePage=activate", app)
        self.assertIn('window.addEventListener("popstate"', app)

    def test_designs_have_front_and_back_preview_actions(self):
        app = (ROOT / "public/app.js").read_text(encoding="utf-8")
        html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        self.assertIn("data-preview-front", app)
        self.assertIn("data-preview-back", app)
        self.assertIn("مساحة علوية خالية 10 ملم", html)



    def test_badge_request_routes_enforce_organizational_scope(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("WITH RECURSIVE scoped_units(id)", source)
        self.assertIn("WHERE e.org_unit_id IN (SELECT id FROM scoped_units)", source)
        self.assertIn('hasScopedPermission(env,user,"badges.condition",current.org_unit_id)', source)
        self.assertIn('hasScopedPermission(env,user,"requests.review",original.org_unit_id)', source)
        self.assertIn('hasScopedPermission(env,user,"requests.review",target.org_unit_id)', source)
        self.assertIn('hasScopedPermission(env,user,"requests.read",row.org_unit_id)', source)
        self.assertIn('hasScopedPermission(env,user,"requests.print",existing.org_unit_id)', source)
        self.assertIn('hasScopedPermission(env,user,"requests.print",row.org_unit_id)', source)

    def test_badge_download_is_self_contained_and_preserves_private_assets(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("id='downloadBadge'", source)
        self.assertIn("document.documentElement.cloneNode(true)", source)
        self.assertIn("credentials:'same-origin'", source)
        self.assertIn("reader.readAsDataURL(imageBlob)", source)
        self.assertIn("canvas.toDataURL('image/png')", source)
        self.assertIn("clone.querySelectorAll('script')", source)
        self.assertIn("URL.createObjectURL(fileBlob)", source)
        self.assertIn("نسخة مستقلة محفوظة على جهازك", source)
        self.assertIn("badgeFilename", source)
        self.assertIn("النسخة المنزلة تتضمن بيانات الموظف وصورته", source)
        self.assertIn("النسخة المنزلة تتضمن بيانات الموظف وصورته", source)

    def test_print_action_supports_device_print_and_save_as_pdf(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("id='printBadge'", source)
        self.assertIn("window.print()", source)
        self.assertIn("طباعة الوجهين / حفظ PDF", source)
        self.assertIn("@page{size:53.98mm 85.60mm;margin:0}", source)
        self.assertIn(".sheet{width:53.98mm;height:85.60mm", source)
        self.assertIn("معاينة الباج قبل الطباعة", source)
        self.assertIn("preview-stage", source)
        self.assertIn("setTimeout(finish,15000)", source)
        self.assertIn("if(img.complete)finish()", source)
        self.assertIn("id='markPrinted' disabled", source)
        self.assertIn("تأكيد إتمام الطباعة", source)


if __name__ == "__main__":
    unittest.main()


class OrganizationalScopeSqlIntegrationTests(unittest.TestCase):
    def setUp(self):
        import sqlite3
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE org_units(id TEXT PRIMARY KEY, parent_id TEXT);
            CREATE TABLE user_permission_scopes(
                user_id TEXT NOT NULL,
                permission_key TEXT NOT NULL,
                org_unit_id TEXT NOT NULL
            );
            CREATE TABLE user_permissions(
                user_id TEXT NOT NULL,
                permission_key TEXT NOT NULL
            );
            CREATE TABLE employees(id TEXT PRIMARY KEY, org_unit_id TEXT);
            CREATE TABLE badge_requests(id TEXT PRIMARY KEY, employee_id TEXT);
            INSERT INTO org_units VALUES
              ('sector-a', NULL), ('center-a', 'sector-a'),
              ('unit-a', 'center-a'), ('sector-b', NULL),
              ('center-b', 'sector-b');
            INSERT INTO employees VALUES
              ('emp-a', 'unit-a'), ('emp-b', 'center-b');
            INSERT INTO badge_requests VALUES ('req-a', 'emp-a'), ('req-b', 'emp-b');
            INSERT INTO user_permissions VALUES ('reviewer-a', 'requests.read');
            INSERT INTO user_permission_scopes VALUES ('reviewer-a', 'requests.read', 'center-a');
        """)

    def tearDown(self):
        self.db.close()

    def test_request_listing_excludes_other_organization_and_includes_descendants(self):
        rows = self.db.execute("""
            WITH RECURSIVE scoped_units(id) AS (
              SELECT org_unit_id FROM user_permission_scopes
              WHERE user_id=? AND permission_key='requests.read'
              UNION
              SELECT child.id FROM org_units child
              JOIN scoped_units parent ON child.parent_id=parent.id
            )
            SELECT r.id FROM badge_requests r
            JOIN employees e ON e.id=r.employee_id
            WHERE e.org_unit_id IN (SELECT id FROM scoped_units)
            ORDER BY r.id
        """, ("reviewer-a",)).fetchall()
        self.assertEqual([row[0] for row in rows], ["req-a"])

    def test_parent_scope_covers_descendants_but_not_sibling_sector(self):
        self.db.execute(
            "UPDATE user_permission_scopes SET org_unit_id='sector-a' WHERE user_id='reviewer-a'"
        )
        rows = self.db.execute("""
            WITH RECURSIVE scoped_units(id) AS (
              SELECT org_unit_id FROM user_permission_scopes
              WHERE user_id=? AND permission_key='requests.read'
              UNION
              SELECT child.id FROM org_units child
              JOIN scoped_units parent ON child.parent_id=parent.id
            )
            SELECT r.id FROM badge_requests r
            JOIN employees e ON e.id=r.employee_id
            WHERE e.org_unit_id IN (SELECT id FROM scoped_units)
            ORDER BY r.id
        """, ("reviewer-a",)).fetchall()
        self.assertEqual([row[0] for row in rows], ["req-a"])

    def test_user_without_scope_sees_no_requests(self):
        rows = self.db.execute("""
            WITH RECURSIVE scoped_units(id) AS (
              SELECT org_unit_id FROM user_permission_scopes
              WHERE user_id=? AND permission_key='requests.read'
              UNION
              SELECT child.id FROM org_units child
              JOIN scoped_units parent ON child.parent_id=parent.id
            )
            SELECT r.id FROM badge_requests r
            JOIN employees e ON e.id=r.employee_id
            WHERE e.org_unit_id IN (SELECT id FROM scoped_units)
        """, ("reviewer-without-scope",)).fetchall()
        self.assertEqual(rows, [])
