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

    def test_all_badge_expiry_guards_use_baghdad_local_date(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn("function baghdadToday(now=new Date())", source)
        self.assertIn('timeZone:"Asia/Baghdad"', source)
        self.assertNotIn("date('now')", source)
        self.assertNotIn("new Date().toISOString().slice(0,10)", source)
        self.assertIn("issued.valid_until>=?)", source)
        self.assertIn("original.valid_until>=?", source)
        self.assertIn(".bind(v.employee_id,baghdadToday()).first()", source)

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


    def test_badge_and_portal_use_sector_only_branding_and_hide_qr_url(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        html = (ROOT / "public/index.html").read_text(encoding="utf-8")
        print_start = source.index('if(cardMatch&&method==="GET")')
        print_end = source.index('const designFile=', print_start)
        print_route = source[print_start:print_end]
        self.assertIn("قطاع الهاشمية للرعاية الصحية الأولية", print_route)
        self.assertNotIn("\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u0635\u062d\u0629", print_route)
        self.assertNotIn("\u062f\u0627\u0626\u0631\u0629 \u0635\u062d\u0629 \u0628\u0627\u0628\u0644", print_route)
        self.assertNotIn("qr-fallback", print_route)
        self.assertIn("منظومة الباج التعريفي", html)
        self.assertIn("قطاع الهاشمية للرعاية الصحية الأولية", html)
        self.assertNotIn("\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u0635\u062d\u0629", html)
        self.assertNotIn("\u062f\u0627\u0626\u0631\u0629 \u0635\u062d\u0629 \u0628\u0627\u0628\u0644", html)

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


    def test_badge_print_supports_allowlisted_size_presets(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn('badgeSizeOptions={cr80:', source)
        self.assertIn('"60x90":{label:', source)
        self.assertIn('"70x100":{label:', source)
        self.assertIn('url.searchParams.get("size")||"cr80"', source)
        self.assertIn("next.searchParams.set('size'", source)
        self.assertIn("id='badgeSize'", source)

    def test_custom_badge_dimensions_are_bounded_and_applied_to_both_sides(self):
        source = (ROOT / "src/index.js").read_text(encoding="utf-8")
        self.assertIn('const customValid=badgeSizeKey==="custom"', source)
        self.assertIn("customWidth>=45&&customWidth<=100", source)
        self.assertIn("customHeight>=60&&customHeight<=140", source)
        self.assertIn("id='badgeWidth'", source)
        self.assertIn("id='badgeHeight'", source)
        self.assertIn("sizeSelect.onchange=()=>{showCustom();applySize();}", source)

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
        self.assertIn("@page{size:\"+badgeWidth+\"mm \"+badgeHeight+\"mm;margin:0}", source)
        self.assertIn(".sheet{width:\"+badgeWidth+\"mm;height:\"+badgeHeight+\"mm", source)
        self.assertIn("معاينة الباج قبل الطباعة", source)
        self.assertIn("preview-stage", source)
        self.assertIn("setTimeout(finish,15000)", source)
        self.assertIn("if(img.complete)finish()", source)
        self.assertIn("id='markPrinted' disabled", source)
        self.assertIn("تأكيد إتمام الطباعة", source)


if __name__ == "__main__":
    unittest.main()
