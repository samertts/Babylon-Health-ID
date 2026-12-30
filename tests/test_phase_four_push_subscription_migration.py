from pathlib import Path
import sqlite3
import unittest


ROOT = Path(__file__).resolve().parents[1]


class PhaseFourPushSubscriptionMigrationTests(unittest.TestCase):
    """Validate migration 0004 in isolation, before the FCM upgrade in 0005."""

    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        for name in (
            "0001_initial.sql",
            "0002_badge_identity_phone.sql",
            "0003_badge_condition.sql",
            "0004_push_subscriptions.sql",
        ):
            self.db.executescript(
                (ROOT / "migrations" / name).read_text(encoding="utf-8")
            )
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('phase4-e1','P4-001','Phase Four Employee','phasefouremployee','phase4-hash')"
        )

    def tearDown(self):
        self.db.close()

    def test_migration_creates_exactly_two_tables_and_two_indexes(self):
        tables = {
            row[0]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table' "
                "AND name IN ('badge_push_subscriptions','badge_push_logs')"
            )
        }
        indexes = {
            row[0]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index' "
                "AND name IN ('idx_badge_push_employee_active','idx_badge_push_logs_created')"
            )
        }
        self.assertEqual(
            tables, {"badge_push_subscriptions", "badge_push_logs"}
        )
        self.assertEqual(
            indexes,
            {"idx_badge_push_employee_active", "idx_badge_push_logs_created"},
        )

    def test_subscription_schema_and_unique_fid_hash(self):
        columns = {
            row[1]
            for row in self.db.execute(
                "PRAGMA table_info(badge_push_subscriptions)"
            )
        }
        self.assertTrue(
            {
                "id", "employee_id", "fid_hash", "fid_ciphertext", "fid_iv",
                "active", "created_at", "updated_at", "last_success_at",
            }.issubset(columns)
        )
        insert = (
            "INSERT INTO badge_push_subscriptions"
            "(id,employee_id,fid_hash,fid_ciphertext,fid_iv) VALUES(?,?,?,?,?)"
        )
        self.db.execute(
            insert, ("sub-1", "phase4-e1", "fid-hash-1", "ciphertext-1", "iv-1")
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                insert, ("sub-2", "phase4-e1", "fid-hash-1", "ciphertext-2", "iv-2")
            )

    def test_subscription_active_flag_is_constrained(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_push_subscriptions"
                "(id,employee_id,fid_hash,fid_ciphertext,fid_iv,active) "
                "VALUES('sub-invalid','phase4-e1','fid-invalid','cipher','iv',2)"
            )

    def test_push_log_status_is_constrained_to_three_values(self):
        for status in ("sent", "failed", "skipped"):
            self.db.execute(
                "INSERT INTO badge_push_logs(id,employee_id,event_type,status) "
                "VALUES(?,?,?,?)",
                ("log-" + status, "phase4-e1", "badge.requested", status),
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_push_logs(id,employee_id,event_type,status) "
                "VALUES('log-invalid','phase4-e1','badge.requested','unknown')"
            )

    def test_employee_deletion_cascades_subscriptions_and_logs(self):
        self.db.execute(
            "INSERT INTO badge_push_subscriptions"
            "(id,employee_id,fid_hash,fid_ciphertext,fid_iv) "
            "VALUES('sub-cascade','phase4-e1','fid-cascade','cipher','iv')"
        )
        self.db.execute(
            "INSERT INTO badge_push_logs(id,employee_id,event_type,status) "
            "VALUES('log-cascade','phase4-e1','badge.requested','skipped')"
        )
        self.db.execute("DELETE FROM employees WHERE id='phase4-e1'")
        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM badge_push_subscriptions WHERE id='sub-cascade'"
            ).fetchone()[0],
            0,
        )
        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM badge_push_logs WHERE id='log-cascade'"
            ).fetchone()[0],
            0,
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
