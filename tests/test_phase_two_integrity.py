import sqlite3
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


class PhaseTwoMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            if migration.name >= "0010_phase_two_employee_data.sql":
                break
            self.db.executescript(migration.read_text(encoding="utf-8"))

        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('admin','admin','Admin','hash','salt','system_admin')"
        )
        self.db.executescript("""
            INSERT INTO org_units(id,parent_id,kind,name) VALUES
              ('sector',NULL,'sector','Sector A'),
              ('division','sector','division','Division A'),
              ('center','division','center','Center A'),
              ('unit','center','unit','Unit A');
            INSERT INTO employees(
              id,employee_number,full_name,normalized_name,national_id_hash,
              org_unit_id,job_title,phone_number
            ) VALUES(
              'employee-1','100','Synthetic Employee','syntheticemployee',
              'test-hmac','unit','Technician','07800000000'
            );
        """)
        for migration in sorted(MIGRATIONS.glob("001*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_phase_two_tables_columns_and_indexes_exist(self):
        tables = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        self.assertTrue({
            "import_batches", "import_batch_rows", "employee_unit_history"
        }.issubset(tables))

        employee_columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(employees)")
        }
        org_columns = {
            row["name"] for row in self.db.execute("PRAGMA table_info(org_units)")
        }
        self.assertTrue({
            "source_type", "source_import_id", "source_row_number"
        }.issubset(employee_columns))
        self.assertTrue({
            "source_type", "source_import_id", "source_row_number"
        }.issubset(org_columns))

        indexes = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='index'"
            )
        }
        self.assertTrue({
            "idx_employees_number_lower",
            "idx_import_batches_status_created",
            "idx_import_batches_creator",
            "idx_import_batch_rows_batch",
            "idx_import_rows_employee_number",
            "idx_import_rows_national_hash",
            "idx_import_rows_normalized_name",
            "idx_import_rows_org_ref",
            "idx_import_rows_org_sibling",
            "idx_employee_unit_history_employee",
            "idx_employee_unit_history_current",
            "idx_org_units_parent_active",
            "idx_employees_org_active",
        }.issubset(indexes))

    def test_import_batches_support_resumable_preparing_status(self):
        self.db.execute(
            "INSERT INTO import_batches(id,import_type,status,source_filename,total_rows,created_by) "
            "VALUES('batch-1','employees','preparing','synthetic.xlsx',2,'admin')"
        )
        self.db.execute(
            "UPDATE import_batches SET status='staged' WHERE id='batch-1'"
        )
        self.assertEqual(
            self.db.execute("SELECT status FROM import_batches WHERE id='batch-1'").fetchone()[0],
            "staged",
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE import_batches SET status='unknown' WHERE id='batch-1'"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO import_batch_rows(id,batch_id,row_number,payload_json) "
                "VALUES('late-row','batch-1',2,'{}')"
            )

    def test_existing_employee_assignment_is_backfilled(self):
        rows = self.db.execute(
            "SELECT employee_id,org_unit_id,valid_to,reason "
            "FROM employee_unit_history WHERE employee_id='employee-1'"
        ).fetchall()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["org_unit_id"], "unit")
        self.assertIsNone(rows[0]["valid_to"])
        self.assertEqual(rows[0]["reason"], "ترحيل أولي من السجل الحالي")

    def test_primary_centers_may_be_direct_children_of_sector(self):
        self.db.execute(
            "INSERT INTO org_units(id,parent_id,kind,name) "
            "VALUES('main-center','sector','center','Main Center')"
        )
        self.assertEqual(
            self.db.execute("SELECT parent_id FROM org_units WHERE id='main-center'").fetchone()[0],
            "sector",
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO org_units(id,parent_id,kind,name) "
                "VALUES('bad-unit','division','unit','Bad Unit')"
            )

    def test_self_parent_and_duplicate_siblings_are_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE org_units SET parent_id='center' WHERE id='center'"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO org_units(id,parent_id,kind,name) "
                "VALUES('duplicate-unit','center','unit',' Unit A ')"
            )

    def test_same_unit_name_is_allowed_under_different_parents(self):
        self.db.execute(
            "INSERT INTO org_units(id,parent_id,kind,name) "
            "VALUES('division-2','sector','division','Division B')"
        )
        self.db.execute(
            "INSERT INTO org_units(id,parent_id,kind,name) "
            "VALUES('center-2','division-2','center','Center A')"
        )
        count = self.db.execute(
            "SELECT COUNT(*) FROM org_units WHERE kind='center' AND name='Center A'"
        ).fetchone()[0]
        self.assertEqual(count, 2)

    def test_parent_with_active_child_cannot_be_deactivated(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE org_units SET active=0 WHERE id='center'"
            )

    def test_active_employee_cannot_be_assigned_to_inactive_unit(self):
        self.db.execute(
            "INSERT INTO org_units(id,parent_id,kind,name) "
            "VALUES('division-2','sector','division','Division B')"
        )
        self.db.execute(
            "UPDATE org_units SET active=0 WHERE id='division-2'"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO employees(id,employee_number,full_name,normalized_name,"
                "national_id_hash,org_unit_id,phone_number) "
                "VALUES('employee-2','101','Synthetic Employee 2','syntheticemployee2',"
                "'test-hmac-2','division-2','07800000001')"
            )

    def test_required_hierarchy_triggers_exist(self):
        triggers = {
            row["name"] for row in self.db.execute(
                "SELECT name FROM sqlite_master WHERE type='trigger'"
            )
        }
        self.assertTrue({
            "trg_import_batch_rows_preparing",
            "trg_org_units_insert_parent",
            "trg_org_units_update_parent",
            "trg_employee_active_org_insert",
            "trg_employee_active_org_update",
        }.issubset(triggers))



class PhaseTwoRuntimeContractTests(unittest.TestCase):
    def test_runtime_readiness_requires_phase_two_schema(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        for required in (
            '"import_batches"', '"import_batch_rows"', '"employee_unit_history"',
            '"source_import_id"', '"idx_employees_number_lower"', '"idx_import_batches_status_created"', '"idx_import_rows_employee_number"', '"idx_import_rows_org_ref"',
            '"idx_employee_unit_history_current"', '"trg_import_batch_rows_preparing"', '"trg_org_units_insert_parent"',
            '"trg_employee_active_org_update"',
        ):
            self.assertIn(required, source)

    def test_employee_import_is_server_staged_and_phone_is_required(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('path==="/api/hr/imports/preview"', source)
        self.assertIn('data.rows.length>10', source)
        self.assertIn('totalRows>1000', source)
        self.assertIn('importFinalize&&method==="POST"', source)
        # Existing chunks are accepted only while the batch is preparing; finalized batches are immutable.
        self.assertIn('batch.status!=="preparing"', source)
        self.assertIn("WHERE id=? AND status='preparing'", source)
        self.assertIn('employee_number_key', source)
        self.assertIn('normalizePhone(row?.phone_number)', source)
        self.assertIn('validPhone(phone)', source)
        self.assertIn('org_unit_path', source)
        self.assertIn('unitPathIds', source)
        app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        self.assertIn("activeEmployeeNextIndex+10", app)
        self.assertIn("activeOrgNextIndex+10", app)
        self.assertIn('json_extract(payload_json,\'$.phone_number\')', source)
        self.assertIn('path==="/api/hr/employees/bulk"', source)
        self.assertIn('staged_import_required', source)

    def test_assignment_changes_require_the_audited_move_endpoint(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("employee_unit_change_requires_move_endpoint", source)
        self.assertIn('"/api/hr/employees/"+', (ROOT / "public" / "app.js").read_text(encoding="utf-8"))
        self.assertIn("employee_unit_history", source)
        self.assertIn("employee_unit_history", (ROOT / "migrations" / "0010_phase_two_employee_data.sql").read_text(encoding="utf-8"))

    def test_ordinary_employee_update_keeps_assignment_immutable_and_audit_atomic(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        start = source.index('const employeeEdit=path.match(')
        end = source.index('const employeeStatus=path.match(', start)
        route = source[start:end]
        self.assertIn("employee_unit_change_requires_move_endpoint", route)
        self.assertIn("await env.DB.batch([", route)
        self.assertIn("INSERT INTO audit_logs", route)
        self.assertIn("audit_recorded:true", route)
        update_sql = route.split('UPDATE employees SET ', 1)[1].split('"', 1)[0]
        self.assertNotIn("org_unit_id=", update_sql)

    def test_employee_status_changes_require_confirmation_and_attribute_escaping(self):
        app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        self.assertIn("adminDialog({title:", app)
        self.assertIn("if(!await adminDialog(", app)
        self.assertNotRegex(app, r"\b(?:prompt|confirm)\s*\(")
        self.assertIn("&#39;", app)
        self.assertIn('"employeeSearch"', app)

    def test_org_api_and_ui_use_the_same_strict_hierarchy(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        app = (ROOT / "public" / "app.js").read_text(encoding="utf-8")
        self.assertIn('center:["division","sector"],unit:["center"]', source)
        self.assertIn('center:["division","sector"],unit:["center"]', app)
        self.assertIn('parent_id IS ?', source)
        self.assertIn('parent_id:resolvedParent', source)
        self.assertIn('"/api/admin/org-units/"+encodeURIComponent(id)', app)
        self.assertIn('/deactivate', app)


class PrivateFileAccessContractTests(unittest.TestCase):
    def test_employee_portraits_require_authenticated_request_read_permission(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        start = source.index('const photoMatch=path.match(')
        end = source.index('const cardMatch=path.match(', start)
        route = source[start:end]
        self.assertIn('if(!await hasPermission(env,user,"requests.read"))', route)
        self.assertIn('SELECT r.portrait_key,e.org_unit_id FROM badge_requests r JOIN employees e ON e.id=r.employee_id WHERE r.id=?', route)
        self.assertIn('hasScopedPermission(env,user,"requests.read",row.org_unit_id)', route)
        self.assertIn('getPrivateFileResponse(env,row.portrait_key)', route)
        self.assertIn('Content-Disposition","inline; filename=portrait', route)
        self.assertNotIn('publicCache:true', route)

    def test_badge_design_files_require_explicit_read_or_print_permission(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        start = source.index('const designFile=path.match(')
        end = source.index('if(path==="/api/admin/stats"', start)
        route = source[start:end]
        self.assertIn('hasPermission(env,user,"designs.read")', route)
        self.assertIn('hasPermission(env,user,"requests.print")', route)
        self.assertIn('if(!canReadAll&&!canPrint)', route)
        self.assertIn('if(!row||(!canReadAll&&!row.approved))', route)
        self.assertNotIn('publicCache:true', route)

    def test_private_file_responses_are_not_cacheable_and_disallow_content_sniffing(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        start = source.index('async function getPrivateFileResponse(')
        end = source.index('async function deletePrivateFile(', start)
        helper = source[start:end]
        self.assertIn('"Cache-Control":publicCache?"public, max-age=300":"private, no-store"', helper)
        self.assertIn('"X-Content-Type-Options":"nosniff"', helper)


class FcmTokenKeyRotationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))
        self.db.execute(
            "INSERT INTO users(id,username,display_name,password_hash,password_salt,role) "
            "VALUES('admin','admin','Admin','hash','salt','system_admin')"
        )
        self.db.execute(
            "INSERT INTO org_units(id,parent_id,kind,name) VALUES('sector',NULL,'sector','Sector A')"
        )
        self.db.execute(
            "INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id,phone_number) "
            "VALUES('employee-1','100','Synthetic Employee','syntheticemployee','test-hmac','sector','07800000000')"
        )

    def tearDown(self):
        self.db.close()

    def test_existing_push_subscriptions_are_marked_as_legacy_v1(self):
        columns = {
            row["name"]: row
            for row in self.db.execute("PRAGMA table_info(badge_push_subscriptions)")
        }
        self.assertIn("token_key_version", columns)
        self.assertEqual(columns["token_key_version"]["dflt_value"], "'v1'")

        self.db.execute(
            "INSERT INTO badge_push_subscriptions("
            "id,employee_id,token_hash,token_ciphertext,token_iv"
            ") VALUES('push-1','employee-1','hash-1','cipher-1','iv-1')"
        )
        row = self.db.execute(
            "SELECT token_key_version FROM badge_push_subscriptions WHERE id='push-1'"
        ).fetchone()
        self.assertEqual(row["token_key_version"], "v1")

    def test_push_key_version_constraint_rejects_unknown_versions(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO badge_push_subscriptions("
                "id,employee_id,token_hash,token_ciphertext,token_iv,token_key_version"
                ") VALUES('push-invalid','employee-1','hash-invalid','cipher','iv','v3')"
            )

    def test_runtime_supports_versioned_keys_and_safe_lazy_rotation(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn('PUSH_TOKEN_ACTIVE_KEY_VERSION', source)
        self.assertIn('PUSH_TOKEN_ENCRYPTION_KEY_V2', source)
        self.assertIn('token_key_version', source)
        self.assertIn('["legacy","v1"].includes(storedKeyVersion)&&activePushKeyVersion(env)==="v2"', source)
        self.assertIn("token_key_version IN ('legacy','v1')", source)
        self.assertIn('decryptPushIdentifier(env,row.token_iv,row.token_ciphertext,storedKeyVersion)', source)
        self.assertIn('version==="legacy"?"v1":version', source)
        self.assertIn('["legacy","v1"].includes(storedKeyVersion)', source)
        self.assertIn("token_key_version IN ('legacy','v1')", source)
        self.assertIn('token_key_version=excluded.token_key_version', source)


if __name__ == "__main__":
    unittest.main(verbosity=2)


class BadgeOperatorProfileMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript((MIGRATIONS / "0001_initial.sql").read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES('admin','admin','Admin','hash','salt','system_admin')")
        self.db.execute("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES('operator','operator','Operator','hash','salt','hr_manager')")
        self.db.executescript((MIGRATIONS / "0009_user_permissions.sql").read_text(encoding="utf-8"))
        self.db.executescript((MIGRATIONS / "0013_user_permission_scopes.sql").read_text(encoding="utf-8"))
        self.db.executescript((MIGRATIONS / "0015_badge_operator_profile.sql").read_text(encoding="utf-8"))
    def tearDown(self): self.db.close()
    def test_existing_hr_manager_remains_unchanged(self):
        self.assertEqual(self.db.execute("SELECT role FROM users WHERE id='operator'").fetchone()[0], "hr_manager")
        self.assertIsNone(self.db.execute("SELECT profile_key FROM user_role_profiles WHERE user_id='operator'").fetchone())
    def test_badge_operator_profile_and_scoped_permissions_preserve_foreign_keys(self):
        self.db.execute("INSERT INTO user_role_profiles(user_id,profile_key,assigned_by) VALUES('operator','badge_operator','admin')")
        self.db.execute("INSERT INTO user_permissions(user_id,permission_key,granted_by) VALUES('operator','requests.read','admin')")
        self.db.execute("INSERT INTO org_units(id,parent_id,kind,name) VALUES('sector',NULL,'sector','Sector')")
        self.db.execute("INSERT INTO user_permission_scopes(id,user_id,permission_key,org_unit_id,granted_by) VALUES('scope','operator','requests.read','sector','admin')")
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertEqual(self.db.execute("SELECT profile_key FROM user_role_profiles WHERE user_id='operator'").fetchone()[0], "badge_operator")
    def test_profile_cannot_be_assigned_to_system_admin(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO user_role_profiles(user_id,profile_key,assigned_by) VALUES('admin','badge_operator','admin')")
    def test_profile_is_unique_and_cascades_on_user_deletion(self):
        self.db.execute("INSERT INTO user_role_profiles(user_id,profile_key,assigned_by) VALUES('operator','badge_operator','admin')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO user_role_profiles(user_id,profile_key,assigned_by) VALUES('operator','badge_operator','admin')")
        self.db.execute("DELETE FROM users WHERE id='operator'")
        self.assertIsNone(self.db.execute("SELECT user_id FROM user_role_profiles WHERE user_id='operator'").fetchone())
    def test_runtime_contract_keeps_role_permission_sets_separate(self):
        source = (ROOT / "src" / "index.js").read_text(encoding="utf-8")
        self.assertIn("COALESCE(profile.profile_key,u.role) AS role", source)
        self.assertIn('user.role==="badge_operator"&&!["requests.read","requests.review","requests.print","badges.condition"].includes(key)', source)
        self.assertIn('requestedRole==="badge_operator"', source)
        self.assertIn('allowedRolePermissions=target.role==="hr_manager"', source)
        self.assertIn('allowedScopeKeys=target.role==="hr_manager"', source)
        self.assertIn('"trg_user_role_profiles_insert_guard"', source)
