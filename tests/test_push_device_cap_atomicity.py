import sqlite3
import unittest


REGISTER_SQL = (
    "INSERT INTO badge_push_subscriptions(id,employee_id,token_hash,token_ciphertext,token_iv,active) "
    "SELECT ?,e.id,?,?,?,1 FROM verification_tokens v JOIN employees e ON e.id=v.employee_id "
    "WHERE v.token_hash=? AND v.used_at IS NULL AND v.expires_at>=? AND e.active=1 "
    "AND (EXISTS (SELECT 1 FROM badge_push_subscriptions existing WHERE existing.token_hash=?) "
    "OR (SELECT COUNT(*) FROM badge_push_subscriptions active WHERE active.employee_id=e.id AND active.active=1)<5) "
    "ON CONFLICT(token_hash) DO UPDATE SET employee_id=excluded.employee_id,"
    "token_ciphertext=excluded.token_ciphertext,token_iv=excluded.token_iv,active=1,updated_at=CURRENT_TIMESTAMP"
)


class AtomicPushDeviceCapTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(
            """
            CREATE TABLE employees(id TEXT PRIMARY KEY, active INTEGER NOT NULL);
            CREATE TABLE verification_tokens(
                token_hash TEXT PRIMARY KEY, employee_id TEXT NOT NULL,
                expires_at INTEGER NOT NULL, used_at TEXT
            );
            CREATE TABLE badge_push_subscriptions(
                id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, token_hash TEXT UNIQUE,
                token_ciphertext TEXT NOT NULL, token_iv TEXT NOT NULL,
                active INTEGER NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO employees VALUES('employee-1', 1);
            INSERT INTO verification_tokens VALUES('verification-1','employee-1',9999999999,NULL);
            """
        )

    def register(self, token_hash):
        return self.db.execute(
            REGISTER_SQL,
            (
                "subscription-" + token_hash,
                token_hash,
                "encrypted-token",
                "iv",
                "verification-1",
                1000,
                token_hash,
            ),
        ).rowcount

    def test_fifth_device_is_allowed_and_sixth_is_rejected_atomically(self):
        for index in range(5):
            self.assertEqual(self.register("token-" + str(index)), 1)
        self.assertEqual(self.register("token-5"), 0)
        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM badge_push_subscriptions WHERE employee_id='employee-1' AND active=1"
            ).fetchone()[0],
            5,
        )

    def test_existing_device_can_refresh_without_consuming_an_extra_slot(self):
        for index in range(5):
            self.assertEqual(self.register("token-" + str(index)), 1)
        self.assertEqual(self.register("token-0"), 1)
        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM badge_push_subscriptions WHERE employee_id='employee-1' AND active=1"
            ).fetchone()[0],
            5,
        )

    def test_inactive_or_expired_verification_cannot_register(self):
        self.db.execute("UPDATE employees SET active=0 WHERE id='employee-1'")
        self.assertEqual(self.register("token-inactive"), 0)
        self.db.execute("UPDATE employees SET active=1 WHERE id='employee-1'")
        self.db.execute(
            "UPDATE verification_tokens SET expires_at=999 WHERE token_hash='verification-1'"
        )
        self.assertEqual(self.register("token-expired"), 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
