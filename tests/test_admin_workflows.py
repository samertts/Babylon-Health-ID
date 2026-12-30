"""Regression guards for administrative transaction and storage failure paths."""
from pathlib import Path
import sqlite3
import unittest


class AdminWorkflowRegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = Path("src/index.js").read_text(encoding="utf-8")
        cls.app = Path("public/app.js").read_text(encoding="utf-8")
        cls.html = Path("public/index.html").read_text(encoding="utf-8")
        cls.worker = Path("public/sw.js").read_text(encoding="utf-8")

    def test_employee_mutations_commit_with_their_audit_events(self):
        self.assertIn('"employee_created","employee"', self.source)
        self.assertIn('"employee_updated","employee"', self.source)
        self.assertIn('"employee_reactivated":"employee_deactivated"', self.source)
        self.assertIn('env.DB.batch([', self.source)

    def test_badge_review_and_design_approval_are_audited_in_the_mutation_batch(self):
        self.assertIn('"badge_request_"+data.status', self.source)
        self.assertIn('"badge_design_approved"', self.source)
        self.assertIn('WHERE id=? AND status=\'pending\'', self.source)

    def test_failed_logo_and_design_database_writes_compensate_uploaded_objects(self):
        self.assertIn('logo_orphan_cleanup_failed', self.source)
        self.assertIn('design_orphan_cleanup_failed', self.source)
        self.assertIn('await deletePrivateFile(env,key)', self.source)
        self.assertIn('previous_logo_cleanup_failed', self.source)

    def test_employee_cannot_open_duplicate_pending_or_approved_badge_requests(self):
        self.assertIn("NOT EXISTS(SELECT 1 FROM badge_requests r WHERE r.employee_id=v.employee_id AND r.status IN ('pending','approved'))", self.source)
        self.assertIn('active_badge_request_exists', self.app)
        self.assertIn('badge_request_submitted', self.source)

    def test_verification_token_is_consumed_only_after_request_creation(self):
        self.assertIn('employee_id IN (SELECT employee_id FROM badge_requests WHERE id=?)', self.source)

    def test_inactive_employees_cannot_be_approved_or_printed(self):
        self.assertIn("AND employee_id IN (SELECT id FROM employees WHERE active=1)", self.source)
        self.assertIn('if(!existing.active) return json({error:"employee_inactive"},409);', self.source)
        self.assertIn('if(!row.employee_active) return json({error:"employee_inactive"},409);', self.source)

    def test_review_and_print_audits_are_written_only_for_state_transitions(self):
        self.assertGreaterEqual(self.source.count("WHERE changes()>0"), 2)
        self.assertIn("NOT EXISTS(SELECT 1 FROM audit_logs WHERE action='badge_printed' AND entity_id=?)", self.source)

    def test_hr_accounts_can_be_reactivated_and_the_action_is_audited(self):
        self.assertIn("enable$/i)", self.source)
        self.assertIn('"hr_account_reactivated"', self.source)
        self.assertIn('data-enable-hr', self.app)

    def test_org_parent_selector_is_filtered_by_unit_kind(self):
        self.assertIn('parentKinds={sector:[],division:["sector"],center:["sector","division"],unit:["division","center"]}', self.app)
        self.assertIn('$("#parentUnit").required=kind!=="sector"', self.app)
        self.assertIn('id="orgUnitRows"', self.html)

    def test_employee_and_org_import_have_separate_preview_and_confirmation_flows(self):
        self.assertIn('id="excelFile"', self.html)
        self.assertIn('id="orgExcelFile"', self.html)
        self.assertIn('id="confirmEmployeeImport"', self.html)
        self.assertIn('id="confirmOrgImport"', self.html)
        self.assertIn('function validateOrgImport(rows)', self.app)
        self.assertIn('function renderEmployeeImport()', self.app)
        self.assertIn('لم تُحفظ أي وحدة بعد', self.app)

    def test_employee_import_resolves_org_unit_and_reports_partial_failures(self):
        self.assertIn('org_unit_id:row.org_unit_id', self.app)
        self.assertIn('failed.push("صف "+row.line', self.app)
        self.assertIn('الحد الآمن للمعاينة (2000 صف)', self.app)

    def test_org_import_creates_parent_units_before_children(self):
        self.assertIn('kindOrder={sector:0,division:1,center:2,unit:3}', self.app)
        self.assertIn('created.set(x.line,d.id)', self.app)

    def test_partial_imports_cannot_be_retried_with_the_same_full_file(self):
        self.assertIn('لا تعِد إرسال الملف نفسه', self.app)
        self.assertIn('لا تعِد رفع الملف نفسه', self.app)
        self.assertIn('button.disabled=true;msg(', self.app)

    def test_import_templates_are_available(self):
        self.assertIn('/templates/employee-registry-template.csv', self.html)
        self.assertIn('/templates/organizational-structure-template.csv', self.html)

    def test_hierarchy_integrity_migration_rejects_invalid_parent_and_duplicate_sibling(self):
        db = sqlite3.connect(":memory:")
        for migration in sorted(Path("migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        db.execute("INSERT INTO org_units(id,kind,name) VALUES('s1','sector','Sector A')")
        db.execute("INSERT INTO org_units(id,parent_id,kind,name) VALUES('d1','s1','division','Division A')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO org_units(id,parent_id,kind,name) VALUES('d2','s1','division',' division a ')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO org_units(id,parent_id,kind,name) VALUES('u1','s1','unit','Unit A')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("UPDATE org_units SET parent_id='d1' WHERE id='s1'")

    def test_active_employee_cannot_be_assigned_to_inactive_org_unit(self):
        db = sqlite3.connect(":memory:")
        for migration in sorted(Path("migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        db.execute("INSERT INTO org_units(id,kind,name,active) VALUES('s1','sector','Sector A',0)")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id) VALUES('e1','100','Test Employee','testemployee','hash','s1')")

    def test_badge_number_is_unique_and_expiry_is_persisted(self):
        db = sqlite3.connect(":memory:")
        for migration in sorted(Path("migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        db.execute("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES('u1','admin1','Admin','h','s','system_admin')")
        db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) VALUES('e1','100','Test Employee','testemployee','hash1')")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,expires_on) VALUES('r1','e1','p1','approved','BHID-ABC1234567','2027-12-31')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,expires_on) VALUES('r2','e1','p2','pending','BHID-ABC1234567','2027-12-31')")
        self.assertEqual(db.execute("SELECT expires_on FROM badge_requests WHERE id='r1'").fetchone()[0], "2027-12-31")

    def test_badge_request_api_assigns_unique_number_and_prints_expiry(self):
        self.assertIn('badgeNumber="BHID-"+crypto.randomUUID()', self.source)
        self.assertIn('badge_number,expires_on', self.source)
        self.assertIn('صالح لغاية:', self.source)

    def test_badge_lifecycle_migration_and_employee_history_are_enforced(self):
        db = sqlite3.connect(":memory:")
        for migration in sorted(Path("migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        db.execute("INSERT INTO org_units(id,kind,name) VALUES('s1','sector','Sector A')")
        db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id) VALUES('e1','100','Test Employee','testemployee','hash1','s1')")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,expires_on) VALUES('r1','e1','p1','printed','BHID-TEST000001','2027-12-31')")
        db.execute("UPDATE employees SET active=0 WHERE id='e1'")
        state = db.execute("SELECT lifecycle_state FROM badge_requests WHERE id='r1'").fetchone()[0]
        self.assertEqual(state, "active")  # Employee status endpoint performs the paired suspension batch.
        history = db.execute("SELECT change_kind,old_org_unit_id,new_org_unit_id FROM employee_org_history WHERE employee_id='e1' ORDER BY rowid DESC LIMIT 1").fetchone()
        self.assertEqual(history[0], "deactivation")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("UPDATE badge_requests SET lifecycle_state='unknown' WHERE id='r1'")

    def test_badge_reissue_chain_is_unique_and_traceable(self):
        db = sqlite3.connect(":memory:")
        for migration in sorted(Path("migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        db.execute("INSERT INTO org_units(id,kind,name) VALUES('s1','sector','Sector A')")
        db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id) VALUES('e1','100','Test Employee','testemployee','hash1','s1')")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,expires_on,lifecycle_state) VALUES('old','e1','p1','printed','BHID-OLD0000001','2027-12-31','lost')")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,expires_on,replaces_request_id) VALUES('new','e1','p1','pending','BHID-NEW0000001','2027-12-31','old')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status,badge_number,expires_on,replaces_request_id) VALUES('new2','e1','p1','pending','BHID-NEW0000002','2027-12-31','old')")
        self.assertEqual(db.execute("SELECT replaces_request_id FROM badge_requests WHERE id='new'").fetchone()[0], "old")

    def test_public_badge_qr_is_signed_and_exposes_only_badge_fields(self):
        self.assertIn('babylon-health-id:public-badge:v1:', self.source)
        self.assertIn('env.BADGE_QR_SECRET', self.source)
        self.assertIn('if(path==="/api/public/badge"&&method==="GET")', self.source)
        self.assertIn('if(path==="/verify"&&method==="GET")', self.source)
        self.assertIn('wa.me/9647801710545', self.source)
        self.assertNotIn('national_id_hash:row', self.source)
        self.assertIn('Cache-Control":"no-store"', self.source)

    def test_public_badge_lookup_rejects_unconfigured_signing_secret(self):
        self.assertIn('env.BADGE_QR_SECRET.length<32', self.source)
        self.assertIn('invalid_or_unavailable_token', self.source)

    def test_print_uses_request_design_snapshot_not_current_design(self):
        source = self.source
        self.assertIn('design_front_key_snapshot?"/api/admin/badge-design-snapshot/"+row.id+"/front"', source)
        self.assertIn('design_back_key_snapshot?"/api/admin/badge-design-snapshot/"+row.id+"/back"', source)
        self.assertIn('SELECT "+column+" AS object_key FROM badge_requests WHERE id=?', source)
        self.assertIn('getPrivateFileResponse(env,row.object_key)', source)

    def test_badge_admin_actions_require_documented_reason(self):
        self.assertIn('if(note.length<5) return json({error:"administrative_reason_required"},400)', self.source)

    def test_badge_design_snapshot_is_preserved_across_reissue(self):
        db = sqlite3.connect(":memory:")
        for migration in sorted(Path("migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        db.execute("INSERT INTO org_units(id,kind,name) VALUES('s1','sector','Sector A')")
        db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash,org_unit_id) VALUES('e1','100','Test Employee','testemployee','hash1','s1')")
        db.execute("INSERT INTO badge_designs(id,name,front_key,back_key,approved,active) VALUES('d1','Design v1','front-v1','back-v1',1,1)")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,design_id,status,badge_number,expires_on,design_name_snapshot,design_front_key_snapshot,design_back_key_snapshot,lifecycle_state) VALUES('old','e1','p1','d1','printed','BHID-OLD0000001','2027-12-31','Design v1','front-v1','back-v1','lost')")
        db.execute("UPDATE badge_designs SET name='Design v2',front_key='front-v2',back_key='back-v2' WHERE id='d1'")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,design_id,status,badge_number,expires_on,lifecycle_state,replaces_request_id,design_name_snapshot,design_front_key_snapshot,design_back_key_snapshot) SELECT 'new',employee_id,portrait_key,design_id,'pending','BHID-NEW0000001','2027-12-31','active','old',design_name_snapshot,design_front_key_snapshot,design_back_key_snapshot FROM badge_requests WHERE id='old'")
        self.assertEqual(db.execute("SELECT design_front_key_snapshot FROM badge_requests WHERE id='new'").fetchone()[0], "front-v1")

    def test_reissue_endpoint_is_system_admin_only_and_audited(self):
        self.assertIn('const reissueMatch=path.match(new RegExp(', self.source)
        self.assertIn('badge_reissue_requested', self.source)
        self.assertIn('badge_already_reissued', self.source)
        self.assertIn('badge_not_eligible_for_reissue', self.source)

    def test_badge_lifecycle_and_employee_history_routes_exist(self):
        self.assertIn('const lifecycleMatch=path.match(', self.source)
        self.assertIn('const employeeHistory=path.match(new RegExp(', self.source)
        self.assertIn('badge_not_active', self.source)
        self.assertIn('lifecycle_state!=="active"', self.source)
        self.assertIn('badges_suspended:!data.active', self.source)

    def test_api_database_failures_are_not_misreported_as_duplicate_employee(self):
        self.assertIn('if(/unique|constraint/i.test(String(e?.message||""))) return json({error:"duplicate_employee_or_invalid_unit"},409);', self.source)
        self.assertIn('throw e;', self.source)

    def test_static_shell_uses_network_first_to_avoid_stale_admin_code(self):
        self.assertIn('babylon-health-id-shell-v2', self.worker)
        self.assertIn('event.respondWith(fetch(request)', self.worker)
        self.assertIn('caches.match(request)', self.worker)

    def test_print_page_uses_external_script_allowed_by_csp(self):
        self.assertIn("script src='/print.js' defer", self.source)
        self.assertNotIn("onclick='window.print()'", self.source)
        self.assertNotIn("document.getElementById('markPrinted').onclick", self.source)
        print_script = Path("public/print.js").read_text(encoding="utf-8")
        self.assertIn('printButton.addEventListener("click"', print_script)
        self.assertIn('markButton.addEventListener("click"', print_script)
        self.assertIn("script-src 'self'", self.source)

    def test_review_update_and_audit_insert_roll_back_together(self):
        db = sqlite3.connect(":memory:")
        db.executescript(Path("migrations/0001_initial.sql").read_text(encoding="utf-8"))
        db.execute("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES('u1','admin1','Admin','h','s','system_admin')")
        db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) VALUES('e1','100','Test Employee','testemployee','hash1')")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status) VALUES('r1','e1','p1','pending')")
        db.execute("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES('a1','u1','seed','test','r1','{}')")
        db.commit()
        try:
            db.execute("BEGIN")
            db.execute("UPDATE badge_requests SET status='approved' WHERE id='r1' AND status='pending'")
            db.execute("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) VALUES('a1','u1','badge_request_approved','badge_request','r1','{}')")
            db.commit()
        except sqlite3.IntegrityError:
            db.rollback()
        self.assertEqual(db.execute("SELECT status FROM badge_requests WHERE id='r1'").fetchone()[0], "pending")

    def test_sqlite_changes_guard_prevents_duplicate_transition_audits(self):
        db = sqlite3.connect(":memory:")
        db.executescript(Path("migrations/0001_initial.sql").read_text(encoding="utf-8"))
        db.execute("INSERT INTO users(id,username,display_name,password_hash,password_salt,role) VALUES('u1','admin1','Admin','h','s','system_admin')")
        db.execute("INSERT INTO employees(id,employee_number,full_name,normalized_name,national_id_hash) VALUES('e1','100','Test Employee','testemployee','hash1')")
        db.execute("INSERT INTO badge_requests(id,employee_id,portrait_key,status) VALUES('r1','e1','p1','pending')")
        db.execute("UPDATE badge_requests SET status='approved' WHERE id='r1' AND status='pending'")
        db.execute("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT 'a1','u1','badge_request_approved','badge_request','r1','{}' WHERE changes()>0")
        db.execute("UPDATE badge_requests SET status='approved' WHERE id='r1' AND status='pending'")
        db.execute("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT 'a2','u1','badge_request_approved','badge_request','r1','{}' WHERE changes()>0")
        self.assertEqual(db.execute("SELECT COUNT(*) FROM audit_logs WHERE action='badge_request_approved'").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
