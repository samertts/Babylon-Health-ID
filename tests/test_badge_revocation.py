from pathlib import Path
import sqlite3
import unittest


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


class BadgeRevocationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys=ON")
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_revocation_columns_and_index_are_present(self):
        columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(badge_requests)")
        }
        self.assertTrue({"revoked_at", "revoked_by", "revocation_reason"}.issubset(columns))
        indexes = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertIn("idx_badge_requests_revoked_at", indexes)
        self.assertEqual(
            self.db.execute("PRAGMA foreign_key_check").fetchall(),
            [],
        )

    def test_badge_operator_does_not_receive_revocation_permission(self):
        grants = {
            row[0] for row in self.db.execute(
                "SELECT permission_key FROM role_permissions WHERE role_id='role-badge-operator'"
            )
        }
        self.assertEqual(
            grants,
            {"requests.read", "requests.review", "requests.print", "badges.condition"},
        )
        self.assertNotIn("badges.revoke", grants)

    def test_revocation_requires_scope_reason_and_preserves_audit(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        start = source.index("const revokeMatch=")
        end = source.index("const replacementMatch=", start)
        route = source[start:end]
        self.assertIn('hasPermission(env,user,"badges.revoke")', route)
        self.assertIn('hasPermission(env,user,"requests.read")', route)
        self.assertIn('hasScopedPermission(env,user,"requests.read",current.org_unit_id)', route)
        self.assertIn('hasScopedPermission(env,user,"badges.revoke",current.org_unit_id)', route)
        self.assertIn("reason.length<5||reason.length>500", route)
        self.assertIn("UPDATE badge_requests SET revoked_at=CURRENT_TIMESTAMP,revoked_by=?,revocation_reason=?", route)
        self.assertIn("'badge_revoked'", route)
        self.assertIn("'badge.revoked'", route)
        self.assertIn("sendBadgePush(env,current.employee_id,\"badge.revoked\"", route)

    def test_revoked_badge_is_invalid_for_qr_print_replacement_and_status(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('const status=badge.revoked_at?"revoked":valid?', source)
        self.assertIn('if(existing.revoked_at) return json({error:"badge_revoked_no_printing"},409)', source)
        self.assertIn('if(row.revoked_at) return json({error:"badge_revoked_no_printing"},409)', source)
        self.assertIn("original.revoked_at IS NULL", source)
        self.assertIn("issued.revoked_at IS NULL", source)
        self.assertIn("revoked_at IS NULL AND NOT EXISTS", source)

    def test_revocation_is_visible_to_employee_and_admin_ui(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        html = (ROOT / "public" / "index.html").read_text(encoding="utf-8")
        self.assertIn("revoked_at,revocation_reason,renewal_of_request_id,review_note", source)
        self.assertIn('badge.revoked_at?"ملغى"', app)
        self.assertIn('data-revoke=', app)
        self.assertIn('conditions.revoked||0', app)
        self.assertIn('value="badges.revoke"', html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
