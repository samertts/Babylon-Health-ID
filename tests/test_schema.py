import sqlite3
from pathlib import Path
import unittest


class InitialMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        for migration in sorted(Path("migrations").glob("*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))

    def test_required_tables_exist(self):
        actual = {
            row["name"]
            for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        expected = {
            "users", "sessions", "user_access_profiles", "org_units", "employees", "badge_designs",
            "badge_requests", "settings", "audit_logs",
            "verification_tokens", "login_attempts",
        }
        self.assertTrue(expected.issubset(actual))

    def test_badge_identity_migration_columns_exist(self):
        employee_columns = {row["name"] for row in self.db.execute("PRAGMA table_info(employees)")}
        badge_columns = {row["name"] for row in self.db.execute("PRAGMA table_info(badge_requests)")}
        self.assertIn("phone_number", employee_columns)
        self.assertTrue({"badge_number", "valid_until", "badge_condition", "condition_note", "condition_updated_at"}.issubset(badge_columns))

    def test_runtime_readiness_schema_contracts_exist(self):
        employee_columns = {row["name"] for row in self.db.execute("PRAGMA table_info(employees)")}
        badge_columns = {row["name"] for row in self.db.execute("PRAGMA table_info(badge_requests)")}
        push_columns = {row["name"] for row in self.db.execute("PRAGMA table_info(badge_push_subscriptions)")}
        self.assertIn("phone_number", employee_columns)
        self.assertTrue({
            "badge_number", "valid_until", "badge_condition",
            "replacement_of_request_id", "replacement_reason",
        }.issubset(badge_columns))
        self.assertTrue({
            "employee_id", "token_hash", "token_ciphertext", "token_iv", "active",
        }.issubset(push_columns))
        indexes = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertTrue({
            "idx_badge_requests_number",
            "idx_badge_replacement_once",
            "idx_badge_push_token",
            "idx_badge_one_pending_per_employee",
        }.issubset(indexes))

    def test_bootstrap_failure_is_logged_and_logo_has_nonbroken_fallback(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        app = (Path(__file__).resolve().parents[1] / "public" / "app.js").read_text(encoding="utf-8")
        html = (Path(__file__).resolve().parents[1] / "public" / "index.html").read_text(encoding="utf-8")
        self.assertIn("bootstrap_transaction_failed", source)
        self.assertIn('error:"bootstrap_failed"', source)
        self.assertIn('id="officialLogo"', html)
        self.assertIn('id="logoFallback"', html)
        self.assertIn("bootstrap_failed:", app)

    def test_request_transaction_consumes_verification_only_after_request_insert(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn(
            "AND EXISTS (SELECT 1 FROM badge_requests r WHERE r.id=? AND r.employee_id=verification_tokens.employee_id)",
            source,
        )
        self.assertIn(
            ").bind(tokenHash,now,requestId),",
            source,
        )

    def test_replacement_migration_links_one_replacement_and_allows_retry_after_rejection(self):
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('e1','100','Employee','employee','hash-1')"
        )
        self.db.execute(
            "INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,badge_condition) "
            "VALUES('old','e1','portrait-old','printed','BHID-2027-ABCDEF1234','lost')"
        )
        self.db.execute(
            "INSERT INTO badge_requests(id,employee_id,portrait_key,status,replacement_of_request_id,replacement_reason) "
            "VALUES('new','e1','portrait-old','pending','old','Damaged badge')"
        )
        row = self.db.execute(
            "SELECT replacement_of_request_id,replacement_reason,status "
            "FROM badge_requests WHERE id='new'"
        ).fetchone()
        self.assertEqual(tuple(row), ("old", "Damaged badge", "pending"))
        old_condition = self.db.execute(
            "SELECT badge_condition FROM badge_requests WHERE id='old'"
        ).fetchone()[0]
        self.assertEqual(old_condition, "lost")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_requests(id,employee_id,portrait_key,status,replacement_of_request_id) "
                "VALUES('duplicate','e1','portrait-old','pending','old')"
            )
        self.db.execute("UPDATE badge_requests SET status='rejected' WHERE id='new'")
        self.db.execute(
            "INSERT INTO badge_requests(id,employee_id,portrait_key,status,replacement_of_request_id) "
            "VALUES('retry','e1','portrait-old','pending','old')"
        )
        self.db.execute("UPDATE badge_requests SET status='approved' WHERE id='retry'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_requests(id,employee_id,portrait_key,status,replacement_of_request_id) "
                "VALUES('duplicate-approved','e1','portrait-old','pending','old')"
            )


    def test_replacement_link_enforces_foreign_key(self):
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('e1','100','Employee','employee','hash-1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_requests(id,employee_id,portrait_key,status,replacement_of_request_id) "
                "VALUES('new','e1','portrait','pending','missing-original')"
            )

    def test_badge_number_is_unique(self):
        self.db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) VALUES('e1','100','Employee','employee','hash-1')")
        self.db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number) VALUES('r1','e1','p1','approved','BHID-2027-ABCDEF1234')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number) VALUES('r2','e1','p2','approved','BHID-2027-ABCDEF1234')")

    def test_badge_condition_constraint_rejects_unknown_values(self):
        self.db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) VALUES('e1','100','Employee','employee','hash-1')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_condition) VALUES('r1','e1','p1','approved','unknown')")

    def test_one_pending_request_per_employee_is_enforced(self):
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('pending-e1','300','Pending Employee','pendingemployee','pending-hash')"
        )
        self.db.execute(
            "INSERT INTO badge_requests(id,employee_id,portrait_key,status) "
            "VALUES('pending-r1','pending-e1','portrait-1','pending')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_requests(id,employee_id,portrait_key,status) "
                "VALUES('pending-r2','pending-e1','portrait-2','pending')"
            )

    def test_active_badge_prevents_duplicate_request(self):
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('active-e1','301','Active Employee','activeemployee','active-hash')"
        )
        self.db.execute(
            "INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,valid_until) "
            "VALUES('active-r1','active-e1','portrait-1','printed','BHID-2027-ABCDEF1234567890ABCD','2027-12-31')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_requests(id,employee_id,portrait_key,status) "
                "VALUES('active-r2','active-e1','portrait-2','pending')"
            )

    def test_login_has_account_level_rate_limit_and_atomic_audit(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("async function rateLimitFailure(env,username)", source)
        self.assertIn("async function accountRateLimitKey(env,username)", source)
        self.assertIn("session_transaction_failed", source)
        self.assertIn("authentication_temporarily_unavailable", source)

    def test_hr_account_creation_is_atomic_with_audit(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("hr_account_transaction_failed", source)
        self.assertIn("account_creation_temporarily_unavailable", source)
        self.assertIn("hr_account_created", source)
        self.assertIn("user_access_profiles(user_id,profile,assigned_by)", source)
        self.assertIn('"badge_reviewer","badge_printer"', source)

    def test_runtime_readiness_requires_integrity_triggers(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("trg_badge_request_no_existing_active_badge", source)
        self.assertIn("trg_badge_approval_no_duplicate_active_badge", source)

    def test_badge_number_lookup_supports_legacy_and_stronger_ids(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("BHID-2027-(?:[A-F0-9]{10}|[A-F0-9]{20})", source)
        self.assertIn("slice(0,20).toUpperCase()", source)

    def test_only_one_system_admin_is_allowed(self):
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('u1','admin1','Admin','hash','salt','system_admin')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
                "VALUES('u2','admin2','Admin 2','hash','salt','system_admin')"
            )

    def test_only_one_active_design_is_allowed(self):
        self.db.execute(
            "INSERT INTO badge_designs(id,name,approved,active) VALUES('d1','Design 1',1,1)"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_designs(id,name,approved,active) VALUES('d2','Design 2',1,1)"
            )

    def test_employee_identifiers_are_unique(self):
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
            "VALUES('e1','100','Test Employee','testemployee','hmac-1')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
                "VALUES('e2','101','Test Employee 2','testemployee2','hmac-1')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) "
                "VALUES('e3','100','Test Employee 3','testemployee3','hmac-3')"
            )

    def test_invalid_user_role_is_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
                "VALUES('u1','badrole','Bad','hash','salt','employee')"
            )


    def test_employee_creation_and_audit_are_atomic(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        start = source.index('if(path==="/api/hr/employees"&&method==="POST")')
        end = source.index('if(path==="/api/hr/employees"&&method==="GET")', start)
        handler = source[start:end]
        self.assertIn("await env.DB.batch([", handler)
        self.assertIn('"employee_created","employee",id', handler)
        self.assertNotIn('await audit(env,user,"employee_created"', handler)

    def test_org_unit_creation_and_audit_are_atomic(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        start = source.index('if(path==="/api/admin/org-units"&&method==="POST")')
        end = source.index('if(path==="/api/public/logo"&&method==="GET")', start)
        handler = source[start:end]
        self.assertIn("await env.DB.batch([", handler)
        self.assertIn('"org_unit_created","org_unit",id', handler)
        self.assertNotIn('await audit(env,user,"org_unit_created"', handler)


    def test_employee_edit_and_status_changes_are_atomic_with_audit(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        employee_edit = source.split('const employeeEdit=', 1)[1].split('const employeeStatus=', 1)[0]
        employee_status = source.split('const employeeStatus=', 1)[1].split('const disableUser=', 1)[0]
        self.assertIn("await env.DB.batch([", employee_edit)
        self.assertIn("employee_updated", employee_edit)
        self.assertIn("await env.DB.batch([", employee_status)
        self.assertIn('"employee_deactivated"', employee_status)
        self.assertIn("badge_push_subscriptions SET active=0", employee_status)

    def test_hr_user_disable_revokes_sessions_and_audits_atomically(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        block = source.split('const disableUser=', 1)[1].split('if(path==="/api/admin/users"', 1)[0]
        self.assertIn("await env.DB.batch([", block)
        self.assertIn("DELETE FROM sessions WHERE user_id=?", block)
        self.assertIn("hr_account_disabled", block)

    def test_badge_condition_and_design_approval_are_atomic_with_audit(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        condition = source.split('const conditionMatch=', 1)[1].split('const replacementMatch=', 1)[0]
        design = source.split('const designApprove=', 1)[1].split('return json({error:"not_found"}', 1)[0]
        self.assertIn("await env.DB.batch([", condition)
        self.assertIn('"badge_condition_"+data.condition', condition)
        self.assertIn("await env.DB.batch([", design)
        self.assertIn("badge_design_approved", design)


    def test_badge_replacement_creation_and_review_are_atomic_with_audit(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        replacement = source.split('const replacementMatch=', 1)[1].split('const review=', 1)[0]
        review = source.split('const review=', 1)[1].split('const photoMatch=', 1)[0]
        self.assertIn("await env.DB.batch([", replacement)
        self.assertIn("badge_replacement_requested", replacement)
        self.assertIn("WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND status='pending')", replacement)
        self.assertNotIn('await audit(env,user,"badge_replacement_requested"', replacement)
        self.assertIn("await env.DB.batch([", review)
        self.assertIn('const action="badge_request_"+data.status', review)
        self.assertIn('const action="badge_request_"+data.status', review)
        self.assertNotIn('await audit(env,user,"badge_request_"', review)

    def test_print_transition_and_audit_are_atomic_and_idempotent(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        printed = source.split('const printedMatch=', 1)[1].split('const cardMatch=', 1)[0]
        self.assertIn("await env.DB.batch([", printed)
        self.assertIn("badge_printed", printed)
        self.assertIn("NOT EXISTS (SELECT 1 FROM audit_logs WHERE action='badge_printed'", printed)
        self.assertNotIn('await audit(env,user,"badge_printed"', printed)


    def test_audit_inserts_are_conditional_on_successful_employee_and_hr_transitions(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        edit = source.split('const employeeEdit=', 1)[1].split('const employeeStatus=', 1)[0]
        status = source.split('const employeeStatus=', 1)[1].split('const disableUser=', 1)[0]
        disable = source.split('const disableUser=', 1)[1].split('if(path==="/api/admin/users"', 1)[0]
        self.assertIn("SELECT ?,?,'employee_updated'", edit)
        self.assertIn("WHERE EXISTS (SELECT 1 FROM employees WHERE id=? AND employee_number=?)", edit)
        self.assertIn("SELECT ?,?,?, 'employee',?,'{}' WHERE EXISTS", status)
        self.assertIn("SELECT ?,?,'hr_account_disabled'", disable)
        self.assertIn("WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND role='hr_manager' AND active=0)", disable)

    def test_state_audit_writes_are_conditional_for_badge_condition_and_design(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        condition = source.split('const conditionMatch=', 1)[1].split('const replacementMatch=', 1)[0]
        design = source.split('const designApprove=', 1)[1].split('return json({error:"not_found"}', 1)[0]
        self.assertIn("WHERE EXISTS (SELECT 1 FROM badge_requests WHERE id=? AND badge_condition=? AND status IN ('approved','printed'))", condition)
        self.assertIn("WHERE EXISTS (SELECT 1 FROM badge_designs WHERE id=? AND approved=1 AND active=1)", design)


    def test_delegated_profiles_are_constrained_and_reference_existing_users(self):
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('admin','admin1','Admin','hash','salt','system_admin')"
        )
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('reviewer','review1','Reviewer','hash','salt','hr_manager')"
        )
        self.db.execute(
            "INSERT INTO user_access_profiles(user_id,profile,assigned_by) "
            "VALUES('reviewer','badge_reviewer','admin')"
        )
        profile = self.db.execute(
            "SELECT profile FROM user_access_profiles WHERE user_id='reviewer'"
        ).fetchone()[0]
        self.assertEqual(profile, "badge_reviewer")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO user_access_profiles(user_id,profile,assigned_by) "
                "VALUES('reviewer','root','admin')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO user_access_profiles(user_id,profile,assigned_by) "
                "VALUES('missing','badge_printer','admin')"
            )

    def test_delegated_role_guards_are_applied_to_review_and_print_endpoints(self):
        source = (Path(__file__).resolve().parents[1] / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('COALESCE(p.profile,u.role) AS role', source)
        self.assertIn('["system_admin","badge_reviewer"]', source)
        self.assertIn('["system_admin","badge_printer"]', source)
        self.assertIn('["system_admin","badge_reviewer","badge_printer"]', source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
