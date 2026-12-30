import sqlite3
from pathlib import Path
import unittest


class PushSchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        for migration in sorted(Path("migrations").glob("*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('e1','100','Test Employee','testemployee','hash-1')"
        )

    def test_push_tables_and_indexes_exist(self):
        tables = {
            row[0] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        self.assertIn("badge_push_subscriptions", tables)
        self.assertIn("badge_push_logs", tables)
        columns = {
            row[1] for row in self.db.execute(
                "PRAGMA table_info(badge_push_subscriptions)"
            )
        }
        self.assertTrue(
            {"employee_id", "token_hash", "token_ciphertext", "token_iv", "active"}.issubset(columns)
        )

    def test_subscription_token_hash_is_unique(self):
        insert = (
            "INSERT INTO badge_push_subscriptions"
            "(id,employee_id,token_hash,token_ciphertext,token_iv) VALUES(?,?,?,?,?)"
        )
        self.db.execute(insert, ("s1", "e1", "hash-1", "cipher-1", "iv-1"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(insert, ("s2", "e1", "hash-1", "cipher-2", "iv-2"))


    def test_legacy_fid_subscription_is_deactivated_by_upgrade(self):
        upgrade_db = sqlite3.connect(":memory:")
        upgrade_db.execute("PRAGMA foreign_keys = ON")
        migrations = sorted(Path("migrations").glob("*.sql"))
        for migration in migrations:
            if migration.name == "0005_fcm_registration_tokens.sql":
                break
            upgrade_db.executescript(migration.read_text(encoding="utf-8"))
        upgrade_db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('legacy-e1','200','Legacy Employee','legacyemployee','legacy-hash')"
        )
        upgrade_db.execute(
            "INSERT INTO badge_push_subscriptions"
            "(id,employee_id,fid_hash,fid_ciphertext,fid_iv,active) "
            "VALUES('legacy-s1','legacy-e1','fid-hash','encrypted-fid','iv',1)"
        )
        upgrade = next(
            path for path in migrations
            if path.name == "0005_fcm_registration_tokens.sql"
        )
        upgrade_db.executescript(upgrade.read_text(encoding="utf-8"))
        row = upgrade_db.execute(
            "SELECT token_hash,token_ciphertext,token_iv,active "
            "FROM badge_push_subscriptions WHERE id='legacy-s1'"
        ).fetchone()
        self.assertEqual(row, ("fid-hash", "encrypted-fid", "iv", 0))
        upgrade_db.close()

    def test_old_fid_columns_are_removed(self):
        columns = {
            row[1] for row in self.db.execute(
                "PRAGMA table_info(badge_push_subscriptions)"
            )
        }
        self.assertTrue({"token_hash", "token_ciphertext", "token_iv"}.issubset(columns))
        self.assertTrue({"fid_hash", "fid_ciphertext", "fid_iv"}.isdisjoint(columns))

    def test_push_log_rejects_unknown_status(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_push_logs(id,employee_id,event_type,status) "
                "VALUES('l1','e1','badge.approved','unknown')"
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
