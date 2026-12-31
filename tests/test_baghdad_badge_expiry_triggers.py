from pathlib import Path
import sqlite3
import unittest


ROOT = Path(__file__).resolve().parents[1]


class BaghdadBadgeExpiryTriggerTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute(
            "CREATE TABLE badge_requests (id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, "
            "status TEXT NOT NULL, badge_condition TEXT NOT NULL, valid_until TEXT NOT NULL)"
        )
        # Simulate the Baghdad date being one day ahead of UTC between 00:00 and 02:59 Iraq time.
        def simulated_date(*args):
            if args == ("now",):
                return "2026-12-30"
            if args == ("now", "+3 hours"):
                return "2026-12-31"
            return None
        self.db.create_function("date", -1, simulated_date)
        migration = ROOT / "migrations" / "0014_baghdad_badge_expiry_triggers.sql"
        self.db.executescript(migration.read_text(encoding="utf-8"))

    def test_badge_expired_by_baghdad_date_does_not_block_new_request(self):
        self.db.execute(
            "INSERT INTO badge_requests VALUES('old','employee-1','approved','active','2026-12-30')"
        )
        self.db.execute(
            "INSERT INTO badge_requests VALUES('new','employee-1','pending','active','2027-12-31')"
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM badge_requests WHERE status='pending'").fetchone()[0],
            1,
        )

    def test_badge_valid_through_baghdad_today_still_blocks_new_request(self):
        self.db.execute(
            "INSERT INTO badge_requests VALUES('current','employee-1','approved','active','2026-12-31')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_requests VALUES('new','employee-1','pending','active','2027-12-31')"
            )

    def test_approval_guard_uses_baghdad_date_not_utc_date(self):
        self.db.execute(
            "INSERT INTO badge_requests VALUES('expired','employee-1','approved','active','2026-12-30')"
        )
        self.db.execute(
            "INSERT INTO badge_requests VALUES('candidate','employee-1','pending','active','2027-12-31')"
        )
        self.db.execute("UPDATE badge_requests SET status='approved' WHERE id='candidate'")
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM badge_requests WHERE status='approved'").fetchone()[0],
            2,
        )

    def test_approval_guard_rejects_two_badges_valid_on_baghdad_today(self):
        self.db.execute(
            "INSERT INTO badge_requests VALUES('candidate','employee-1','pending','active','2027-12-31')"
        )
        self.db.execute(
            "INSERT INTO badge_requests VALUES('current','employee-1','approved','active','2026-12-31')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE badge_requests SET status='approved' WHERE id='candidate'")


if __name__ == "__main__":
    unittest.main(verbosity=2)
