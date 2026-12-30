from pathlib import Path
import unittest


class BadgePrintAtomicityContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")

    def test_print_transition_and_audit_share_one_d1_batch(self):
        start = self.worker.index('if(printedMatch&&method==="POST")')
        end = self.worker.index('const cardMatch=', start)
        route = self.worker[start:end]
        self.assertIn("env.DB.batch([", route)
        self.assertIn("UPDATE badge_requests SET status='printed'", route)
        self.assertIn('INSERT INTO audit_logs', route)
        self.assertNotIn("await audit(env,user", route)

    def test_printing_is_idempotent(self):
        start = self.worker.index('if(printedMatch&&method==="POST")')
        end = self.worker.index('const cardMatch=', start)
        route = self.worker[start:end]
        self.assertIn('already_printed:true', route)
        self.assertIn('existing.status!=="approved"', route)

    def test_print_requires_official_logo_and_active_approved_design(self):
        start = self.worker.index('if(cardMatch&&method==="GET")')
        end = self.worker.index('const designFile=', start)
        route = self.worker[start:end]
        self.assertIn('official_logo_required', route)
        self.assertIn('official_logo_file_missing', route)
        self.assertIn('approved_design_required', route)

    def test_employee_request_requires_logo_and_active_approved_design(self):
        start = self.worker.index('if(path==="/api/employee/request"&&method==="POST")')
        end = self.worker.index('if(path==="/api/hr/employees"&&method==="POST")', start)
        route = self.worker[start:end]
        self.assertIn('approved_design_required', route)
        self.assertIn('official_logo_required', route)
        self.assertIn('official_logo_file_missing', route)

    def test_print_contains_unique_badge_number_and_expiration_date(self):
        start = self.worker.index('if(cardMatch&&method==="GET")')
        end = self.worker.index('const designFile=', start)
        route = self.worker[start:end]
        self.assertIn('row.badge_number', route)
        self.assertIn('expiryLabel', route)
        self.assertIn('valid_until', route)
        self.assertIn('badge_not_active', route)
        self.assertIn('badge_expired', route)
        self.assertIn('باج تعريفي', route)

    def test_print_uses_babylon_54x86mm_layout_with_all_required_fields(self):
        start = self.worker.index('if(cardMatch&&method==="GET")')
        end = self.worker.index('const designFile=', start)
        route = self.worker[start:end]
        for label in ("الاسم الكامل", "العنوان الوظيفي", "الشعبة / المركز الصحي", "الوحدة", "الرقم الوظيفي", "الرقم التسلسلي", "صالح لغاية"):
            with self.subTest(label=label):
                self.assertIn(label, route)
        self.assertIn("@page{size:54mm 86mm", route)
        self.assertIn("back-content", route)
        self.assertIn("row.parent_org_unit", route)
        self.assertIn("row.org_kind", route)

    def test_badge_serial_uses_hashemiyah_prefix(self):
        start = self.worker.index('if(path==="/api/employee/request"&&method==="POST")')
        end = self.worker.index('if(path==="/api/hr/employees"&&method==="POST")', start)
        route = self.worker[start:end]
        self.assertIn('const badgeNumber="HSH-"', route)

    def test_only_approved_requests_can_be_printed(self):
        start = self.worker.index('if(printedMatch&&method==="POST")')
        end = self.worker.index('const cardMatch=', start)
        route = self.worker[start:end]
        self.assertIn('request_must_be_approved_before_printing', route)


if __name__ == "__main__":
    unittest.main(verbosity=2)
