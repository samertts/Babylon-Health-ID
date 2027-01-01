from pathlib import Path
import sqlite3
import unittest


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


class BadgeRenewalTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_renewal_link_column_and_index_exist(self):
        columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(badge_requests)")
        }
        self.assertIn("renewal_of_request_id", columns)
        indexes = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertIn("idx_badge_requests_renewal_of", indexes)
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_new_request_links_only_the_latest_expired_active_badge(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("previous.valid_until<? ORDER BY previous.submitted_at DESC LIMIT 1", source)
        self.assertIn("previous.badge_condition='active' AND previous.revoked_at IS NULL", source)
        self.assertIn("issued.badge_condition IN ('damaged','lost') AND issued.valid_until>=?", source)

    def test_renewal_uses_new_issue_year_and_one_year_validity(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("function baghdadYear(now=new Date())", source)
        self.assertIn('return String(baghdadYear(now)+1)+"-12-31"', source)
        self.assertIn('"BHID-"+issueYear+"-"', source)
        self.assertNotIn("valid_until='2027-12-31'", source)
        self.assertNotIn("BHID-2027-", source)
        self.assertIn("BHID-[0-9]{4}-(?:[A-F0-9]{10}|[A-F0-9]{20})", source)

    def test_renewal_is_identified_in_admin_and_employee_views(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        self.assertIn("r.renewal_of_request_id", source)
        self.assertIn("renewal_of_request_id,review_note", source)
        self.assertIn('x.renewal_of_request_id?" – طلب تجديد"', app)
        self.assertIn("طلب تجديد بعد انتهاء الصلاحية", app)


if __name__ == "__main__":
    unittest.main(verbosity=2)
