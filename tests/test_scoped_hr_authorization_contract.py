import sqlite3
import unittest
from pathlib import Path


class ScopedHrAuthorizationContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.worker = Path("src/index.js").read_text(encoding="utf-8")
        cls.app = Path("public/app.js").read_text(encoding="utf-8")
        cls.html = Path("public/index.html").read_text(encoding="utf-8")
        cls.migration = Path("migrations/0013_user_permission_scopes.sql").read_text(encoding="utf-8")

    def test_hr_role_is_limited_to_registry_and_org_lookup(self):
        self.assertIn('user.role==="hr_manager"&&!["employees.read","employees.write","org.read"].includes(key)', self.worker)
        self.assertIn('hr_permission_outside_allowed_set', self.worker)

    def test_scope_grants_are_admin_only_and_limited_to_supported_permissions(self):
        start = self.worker.index('const userScopes=path.match')
        end = self.worker.index('const userUpdate=path.match', start)
        route = self.worker[start:end]
        self.assertIn('user.role!=="system_admin"', route)
        self.assertIn('["employees.read","employees.write","org.read","requests.read","requests.review","requests.print","badges.condition"].includes(key)', route)
        self.assertIn('hasPermission(env,target,key)', route)
        self.assertIn('user_permission_scopes', route)
        self.assertIn('user_scopes_replaced', route)

    def test_employee_operations_are_scoped_server_side(self):
        for marker in (
            'hasScopedPermission(env,user,"employees.write",unit)',
            'hasScopedPermission(env,user,"employees.write",employee.org_unit_id)',
            'hasScopedPermission(env,user,"employees.read",employee.org_unit_id)',
            'hasScopedPermission(env,user,"employees.write",current.org_unit_id)',
            'unassigned_employee_registry_is_admin_only',
        ):
            self.assertIn(marker, self.worker)

    def test_org_tree_is_filtered_to_granted_subtrees(self):
        self.assertIn('user_permission_scopes', self.worker)
        self.assertIn('descendants(id)', self.worker)
        self.assertIn("permission_key='org.read'", self.worker)
        self.assertIn("permission_key='employees.read'", self.worker)
        self.assertIn("allowed_units(id)", self.worker)
        self.assertGreaterEqual(self.worker.count("scoped_import_workflow_not_enabled"), 6)

    def test_employee_list_sql_returns_only_scoped_subtree(self):
        route_start = self.worker.index('if(path==="/api/hr/employees"&&method==="GET")')
        route_end = self.worker.index('if(path==="/api/admin/users"&&method==="POST")', route_start)
        route = self.worker[route_start:route_end]
        marker = 'env.DB.prepare("WITH RECURSIVE allowed_units(id) AS (SELECT org_unit_id FROM user_permission_scopes'
        start = route.index(marker)
        sql_start = route.index('"', start) + 1
        sql_end = route.index('").bind(user.id,user.role)', sql_start)
        query = route[sql_start:sql_end]
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE org_units(id TEXT PRIMARY KEY,parent_id TEXT,name TEXT);
            CREATE TABLE user_permission_scopes(user_id TEXT,permission_key TEXT,org_unit_id TEXT);
            CREATE TABLE employees(
                id TEXT PRIMARY KEY,employee_number TEXT,full_name TEXT,job_title TEXT,
                phone_number TEXT,org_unit_id TEXT,active INTEGER,created_at TEXT,
                source_type TEXT,source_import_id TEXT,source_row_number INTEGER
            );
            INSERT INTO org_units VALUES
                ('sector-a',NULL,'Sector A'),('center-a','sector-a','Center A'),
                ('unit-a','center-a','Unit A'),('sector-b',NULL,'Sector B'),
                ('center-b','sector-b','Center B');
            INSERT INTO user_permission_scopes VALUES ('hr-a','employees.read','sector-a');
            INSERT INTO employees VALUES
                ('e-a','A-001','Synthetic A',NULL,NULL,'unit-a',1,'2027-01-01','manual',NULL,NULL),
                ('e-b','B-001','Synthetic B',NULL,NULL,'center-b',1,'2027-01-01','manual',NULL,NULL),
                ('e-null','N-001','Synthetic Unassigned',NULL,NULL,NULL,1,'2027-01-01','manual',NULL,NULL);
            """
        )
        rows = db.execute(query, ("hr-a", "hr_manager")).fetchall()
        self.assertEqual([row[0] for row in rows], ["e-a"])
        admin_rows = db.execute(query, ("system-admin", "system_admin")).fetchall()
        self.assertEqual({row[0] for row in admin_rows}, {"e-a", "e-b", "e-null"})
        db.close()

    def test_employee_move_history_and_audit_require_the_successful_conditional_move(self):
        route_start = self.worker.index("const employeeMove=path.match")
        route_end = self.worker.index("const employeeHistory=path.match", route_start)
        route = self.worker[route_start:route_end]
        self.assertIn("WHERE changes()=1 AND EXISTS", route)
        self.assertIn("WHERE EXISTS (SELECT 1 FROM audit_logs WHERE id=?)", route)
        self.assertIn("const results=await env.DB.batch(statements)", route)
        marker = 'env.DB.prepare("UPDATE employees SET org_unit_id='
        start = route.index(marker)
        sql_start = route.index('"', start) + 1
        sql_end = route.index('").bind', sql_start)
        update_sql = route[sql_start:sql_end]
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE employees(id TEXT PRIMARY KEY,org_unit_id TEXT,updated_at TEXT);
            CREATE TABLE audit_logs(id TEXT PRIMARY KEY,actor_user_id TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT);
            CREATE TABLE employee_unit_history(id TEXT PRIMARY KEY,employee_id TEXT,org_unit_id TEXT,valid_from TEXT,valid_to TEXT,reason TEXT,changed_by TEXT);
            INSERT INTO employees VALUES('e1','unit-b','2027-01-01');
            INSERT INTO employee_unit_history VALUES('h1','e1','unit-b','2026-01-01',NULL,'Initial','admin');
            """
        )
        # The request was authorized while the employee was in unit-a, but a concurrent move put it in unit-b.
        update = db.execute(update_sql,("unit-b","e1","unit-a"))
        self.assertEqual(update.rowcount,0)
        audit_id="move-audit"
        db.execute(
            "INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) "
            "SELECT ?,?,'employee_unit_moved','employee',?,'{}' WHERE changes()=1 AND EXISTS "
            "(SELECT 1 FROM employees WHERE id=? AND org_unit_id=?)",
            (audit_id,"hr-a","e1","e1","unit-b"),
        )
        db.execute(
            "UPDATE employee_unit_history SET valid_to='2027-01-02' WHERE employee_id='e1' "
            "AND EXISTS (SELECT 1 FROM audit_logs WHERE id=?)",
            (audit_id,),
        )
        db.execute(
            "INSERT INTO employee_unit_history(id,employee_id,org_unit_id,valid_from,reason,changed_by) "
            "SELECT 'h2','e1','unit-b','2027-01-02','Move','hr-a' "
            "WHERE EXISTS (SELECT 1 FROM audit_logs WHERE id=?)",
            (audit_id,),
        )
        self.assertEqual(db.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0],0)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM employee_unit_history WHERE valid_to IS NOT NULL").fetchone()[0],0)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM employee_unit_history").fetchone()[0],1)
        db.close()

    def test_employee_edit_sql_rechecks_the_verified_unit_at_write_time(self):
        route_start = self.worker.index("const employeeEdit=path.match")
        route_end = self.worker.index("const employeeStatus=path.match", route_start)
        route = self.worker[route_start:route_end]
        marker = 'env.DB.prepare("UPDATE employees SET employee_number='
        start = route.index(marker)
        sql_start = route.index('"', start) + 1
        sql_end = route.index('")', sql_start)
        update_sql = route[sql_start:sql_end]
        self.assertIn("AND org_unit_id IS ?", update_sql)
        self.assertIn("WHERE changes()=1", route)
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE employees(id TEXT PRIMARY KEY,org_unit_id TEXT,employee_number TEXT,full_name TEXT,
                normalized_name TEXT,national_id_hash TEXT,job_title TEXT,phone_number TEXT,updated_at TEXT);
            CREATE TABLE audit_logs(id TEXT PRIMARY KEY,actor_user_id TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT);
            INSERT INTO employees VALUES('e1','unit-b','B-1','Before','before',NULL,'Old','+9647000000000','2027-01-01');
            """
        )
        parameters = ("A-2","After","after",None,"New","+9647000000001","e1","unit-a")
        result = db.execute(update_sql, parameters)
        self.assertEqual(result.rowcount, 0, "A moved employee must not be updated using the stale authorized unit.")
        self.assertEqual(db.execute("SELECT employee_number,full_name FROM employees WHERE id='e1'").fetchone(),("B-1","Before"))
        # The audit guard is evaluated on the same connection immediately after the conditional update.
        audit_sql = "INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,details_json) SELECT 'a1','hr-a','employee_updated','employee','e1','{}' WHERE changes()=1"
        db.execute(audit_sql)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0],0)
        db.close()

    def test_employee_status_sql_rechecks_unit_and_only_audits_real_transition(self):
        route_start = self.worker.index("const employeeStatus=path.match")
        route_end = self.worker.index("const disableUser=path.match", route_start)
        route = self.worker[route_start:route_end]
        marker = 'env.DB.prepare("UPDATE employees SET active='
        start = route.index(marker)
        sql_start = route.index('"', start) + 1
        sql_end = route.index('")', sql_start)
        update_sql = route[sql_start:sql_end]
        self.assertIn("AND org_unit_id IS ?", update_sql)
        self.assertIn("AND active<>?", update_sql)
        self.assertIn("WHERE changes()=1", route)
        db = sqlite3.connect(":memory:")
        db.execute("CREATE TABLE employees(id TEXT PRIMARY KEY,org_unit_id TEXT,active INTEGER,updated_at TEXT)")
        db.execute("INSERT INTO employees VALUES('e1','unit-b',1,'2027-01-01')")
        result = db.execute(update_sql,(0,"e1","unit-a",0))
        self.assertEqual(result.rowcount,0)
        self.assertEqual(db.execute("SELECT active FROM employees WHERE id='e1'").fetchone()[0],1)
        db.close()

    def test_dynamic_role_grants_still_require_explicit_user_scope(self):
        helper = self.worker.split("async function hasScopedPermission", 1)[1].split("async function hasOrgScope", 1)[0]
        self.assertIn("scope.user_id=?", helper)
        self.assertIn("scope.permission_key=?", helper)
        self.assertIn("scope.org_unit_id IN (SELECT id FROM ancestors)", helper)
        self.assertNotIn("JOIN user_permissions permission", helper)
        permission_helper = self.worker.split("async function hasPermission", 1)[1].split("async function requirePermission", 1)[0]
        self.assertIn("user_role_assignments", permission_helper)
        self.assertIn("role_permissions", permission_helper)
        self.assertIn("role.active=1", permission_helper)
        self.assertIn("user_role_profiles", permission_helper)
        self.assertIn("role.code='badge_operator'", permission_helper)
        self.assertIn("profile.profile_key='badge_operator'", permission_helper)
        auth_permissions = self.worker.split('if(path==="/api/auth/permissions"', 1)[1].split('if(path==="/api/public/badge-status"', 1)[0]
        self.assertIn("user_role_assignments", auth_permissions)
        self.assertIn("role_permissions", auth_permissions)
        scope_route = self.worker.split("const userScopes=path.match", 1)[1].split("const userUpdate=path.match", 1)[0]
        self.assertIn("role_permissions", scope_route)
        self.assertIn("role.active=1", scope_route)

    def test_dynamic_role_assignment_is_admin_only_and_audited(self):
        role_routes = self.worker.split('if(path==="/api/admin/roles"', 1)[1].split("const userScopes=path.match", 1)[0]
        self.assertIn('user.role!=="system_admin"', role_routes)
        self.assertIn("user_role_assignments", role_routes)
        self.assertIn("roles WHERE id=? AND active=1", role_routes)
        self.assertIn("user_role_assigned", role_routes)
        self.assertIn("cannot_change_current_admin_role", role_routes)
        self.assertIn("role_permissions", role_routes)
        self.assertIn("role_permissions_exceed_account_policy", role_routes)
        self.assertIn('selected.code==="badge_operator"', role_routes)
        self.assertIn('["employees.read","employees.write","org.read"].sort()', role_routes)
        self.assertIn('["badges.condition","requests.print","requests.read","requests.review"].sort()', role_routes)
        self.assertIn("user_role_profiles", role_routes)
        self.assertIn("DELETE FROM user_permission_scopes WHERE user_id=? AND permission_key IN ('requests.read','requests.review','requests.print','badges.condition')", role_routes)
        self.assertIn("ON CONFLICT(user_id) DO UPDATE SET role_id=excluded.role_id", role_routes)

    def test_auth_and_admin_permission_lists_require_badge_operator_profile(self):
        auth_start = self.worker.index('if(path==="/api/auth/permissions"&&method==="GET")')
        auth_end = self.worker.index('if(path==="/api/public/badge-status"', auth_start)
        auth_route = self.worker[auth_start:auth_end]
        auth_marker = "env.DB.prepare(`SELECT direct.permission_key"
        auth_sql_start = auth_route.index("`", auth_route.index(auth_marker)) + 1
        auth_sql_end = auth_route.index("`).bind(user.id,user.id)", auth_sql_start)
        auth_sql = auth_route[auth_sql_start:auth_sql_end]

        admin_start = self.worker.index('if(path==="/api/admin/users"&&method==="GET")')
        admin_end = self.worker.index("const permissionTarget=path.match", admin_start)
        admin_route = self.worker[admin_start:admin_end]
        admin_marker = "env.DB.prepare(`SELECT direct.user_id,direct.permission_key"
        admin_sql_start = admin_route.index("`", admin_route.index(admin_marker)) + 1
        admin_sql_end = admin_route.index("`).all()", admin_sql_start)
        admin_sql = admin_route[admin_sql_start:admin_sql_end]

        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT);
            CREATE TABLE user_permissions(user_id TEXT,permission_key TEXT);
            CREATE TABLE user_role_assignments(user_id TEXT,role_id TEXT);
            CREATE TABLE roles(id TEXT PRIMARY KEY,code TEXT,active INTEGER);
            CREATE TABLE role_permissions(role_id TEXT,permission_key TEXT);
            CREATE TABLE user_role_profiles(user_id TEXT,profile_key TEXT);
            INSERT INTO users VALUES('u1','hr_manager');
            INSERT INTO roles VALUES('r1','badge_operator',1);
            INSERT INTO user_role_assignments VALUES('u1','r1');
            INSERT INTO role_permissions VALUES('r1','requests.read');
            INSERT INTO user_permissions VALUES('u1','requests.review');
            """
        )
        self.assertEqual(db.execute(auth_sql,("u1","u1")).fetchall(),[])
        self.assertEqual(db.execute(admin_sql).fetchall(),[])
        db.execute("INSERT INTO user_role_profiles VALUES('u1','badge_operator')")
        self.assertEqual(db.execute(auth_sql,("u1","u1")).fetchall(),[("requests.read",)])
        self.assertEqual(db.execute(admin_sql).fetchall(),[("u1","requests.read")])
        db.execute("INSERT INTO role_permissions VALUES('r1','requests.review')")
        self.assertEqual(set(db.execute(auth_sql,("u1","u1")).fetchall()),{("requests.read",),("requests.review",)})
        self.assertEqual(set(db.execute(admin_sql).fetchall()),{("u1","requests.read"),("u1","requests.review")})
        db.close()

    def test_badge_operator_profile_is_required_for_badge_permissions(self):
        permission_helper = self.worker.split("async function hasPermission", 1)[1].split("async function requirePermission", 1)[0]
        marker = "env.DB.prepare(`SELECT 1 AS allowed"
        start = permission_helper.index(marker)
        sql_start = permission_helper.index("`", start) + 1
        sql_end = permission_helper.index("`).bind(key,user.id).first()", sql_start)
        profile_query = permission_helper[sql_start:sql_end]
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE user_role_profiles(user_id TEXT,profile_key TEXT);
            CREATE TABLE user_role_assignments(user_id TEXT,role_id TEXT);
            CREATE TABLE roles(id TEXT PRIMARY KEY,code TEXT,active INTEGER);
            CREATE TABLE role_permissions(role_id TEXT,permission_key TEXT);
            INSERT INTO roles VALUES('r1','badge_operator',1),('r2','badge_operator',0);
            INSERT INTO user_role_assignments VALUES('u1','r1');
            INSERT INTO role_permissions VALUES('r1','requests.read'),('r1','requests.print');
            """
        )
        self.assertIsNone(db.execute(profile_query,("requests.read","u1")).fetchone())
        db.execute("INSERT INTO user_role_profiles VALUES('u1','badge_operator')")
        self.assertIsNotNone(db.execute(profile_query,("requests.read","u1")).fetchone())
        self.assertIsNone(db.execute(profile_query,("requests.review","u1")).fetchone())
        db.execute("UPDATE user_role_assignments SET role_id='r2' WHERE user_id='u1'")
        self.assertIsNone(db.execute(profile_query,("requests.read","u1")).fetchone())
        db.close()

    def test_scope_insert_revalidates_role_and_profile_inside_atomic_batch(self):
        scope_route = self.worker.split("const userScopes=path.match", 1)[1].split("if(userScopes&&method===\"GET\")", 1)[0]
        marker = "env.DB.prepare(`INSERT INTO user_permission_scopes"
        start = scope_route.index(marker)
        sql_start = scope_route.index("`", start) + 1
        sql_end = scope_route.index("`).bind(", sql_start)
        insert_sql = scope_route[sql_start:sql_end]
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE users(id TEXT PRIMARY KEY,active INTEGER,role TEXT);
            CREATE TABLE roles(id TEXT PRIMARY KEY,code TEXT,active INTEGER);
            CREATE TABLE role_permissions(role_id TEXT,permission_key TEXT);
            CREATE TABLE user_role_assignments(user_id TEXT PRIMARY KEY,role_id TEXT);
            CREATE TABLE user_role_profiles(user_id TEXT,profile_key TEXT);
            CREATE TABLE user_permissions(user_id TEXT,permission_key TEXT);
            CREATE TABLE org_units(id TEXT PRIMARY KEY,active INTEGER);
            CREATE TABLE user_permission_scopes(
                id TEXT PRIMARY KEY,user_id TEXT NOT NULL,permission_key TEXT NOT NULL,
                org_unit_id TEXT NOT NULL,granted_by TEXT NOT NULL
            );
            INSERT INTO users VALUES('u1',1,'hr_manager');
            INSERT INTO roles VALUES('r1','badge_operator',1);
            INSERT INTO role_permissions VALUES('r1','requests.read');
            INSERT INTO user_role_assignments VALUES('u1','r1');
            INSERT INTO user_role_profiles VALUES('u1','badge_operator');
            INSERT INTO org_units VALUES('unit-a',1);
            """
        )
        params=("s1","u1","requests.read","u1","requests.read","requests.read","u1",
            "u1","requests.read","requests.read","u1","unit-a","unit-a","admin")
        inserted=db.execute(insert_sql,params)
        self.assertEqual(inserted.rowcount,1)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM user_permission_scopes").fetchone()[0],1)

        # Simulate a concurrent role downgrade occurring after request validation but before the batch insert.
        db.execute("DELETE FROM user_permission_scopes WHERE user_id='u1'")
        db.execute("DELETE FROM user_role_profiles WHERE user_id='u1'")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(insert_sql,("s2","u1","requests.read","u1","requests.read","requests.read","u1",
                "u1","requests.read","requests.read","u1","unit-a","unit-a","admin"))
        self.assertEqual(db.execute("SELECT COUNT(*) FROM user_permission_scopes").fetchone()[0],0)
        db.close()

    def test_badge_request_list_is_filtered_to_the_explicit_request_scope(self):
        route_start = self.worker.index('if(path==="/api/admin/requests"&&method==="GET")')
        route_end = self.worker.index("const conditionMatch=path.match", route_start)
        route = self.worker[route_start:route_end]
        marker = 'env.DB.prepare("WITH RECURSIVE allowed_units(id) AS (SELECT org_unit_id FROM user_permission_scopes'
        start = route.index(marker)
        sql_start = route.index('"', start) + 1
        sql_end = route.index('").bind(user.id,user.role)', sql_start)
        query = route[sql_start:sql_end]
        self.assertIn("permission_key='requests.read'", query)
        self.assertIn("e.org_unit_id IN (SELECT id FROM allowed_units)", query)
        db = sqlite3.connect(":memory:")
        db.executescript(
            """
            CREATE TABLE org_units(id TEXT PRIMARY KEY,parent_id TEXT,name TEXT);
            CREATE TABLE user_permission_scopes(user_id TEXT,permission_key TEXT,org_unit_id TEXT);
            CREATE TABLE employees(id TEXT PRIMARY KEY,org_unit_id TEXT,employee_number TEXT,full_name TEXT,job_title TEXT);
            CREATE TABLE badge_requests(id TEXT PRIMARY KEY,employee_id TEXT,status TEXT,badge_condition TEXT,condition_note TEXT,condition_updated_at TEXT,badge_number TEXT,submitted_at TEXT,replacement_of_request_id TEXT,replacement_reason TEXT);
            INSERT INTO org_units VALUES('sector-a',NULL,'Sector A'),('unit-a','sector-a','Unit A'),('sector-b',NULL,'Sector B');
            INSERT INTO user_permission_scopes VALUES('operator-a','requests.read','sector-a');
            INSERT INTO employees VALUES('e-a','unit-a','A-1','Synthetic A','Operator'),('e-b','sector-b','B-1','Synthetic B','Operator');
            INSERT INTO badge_requests VALUES('r-a','e-a','pending','active',NULL,NULL,NULL,'2027-01-01',NULL,NULL),('r-b','e-b','pending','active',NULL,NULL,NULL,'2027-01-01',NULL,NULL);
            """
        )
        rows=db.execute(query,("operator-a","hr_manager")).fetchall()
        self.assertEqual([row[0] for row in rows],["r-a"])
        admin_rows=db.execute(query,("root","system_admin")).fetchall()
        self.assertEqual({row[0] for row in admin_rows},{"r-a","r-b"})
        db.close()

    def test_badge_sensitive_routes_enforce_resource_scope(self):
        conditions = [
            ('const conditionMatch=path.match', 'const replacementMatch=path.match', 'hasScopedPermission(env,user,"badges.condition",current.org_unit_id)'),
            ('const replacementMatch=path.match', 'const review=path.match', 'hasScopedPermission(env,user,"requests.review",original.org_unit_id)'),
            ('const review=path.match', 'const photoMatch=path.match', 'hasScopedPermission(env,user,"requests.review",target.org_unit_id)'),
            ('const photoMatch=path.match', 'const printedMatch=path.match', 'hasScopedPermission(env,user,"requests.read",row.org_unit_id)'),
            ('const printedMatch=path.match', 'const cardMatch=path.match', 'hasScopedPermission(env,user,"requests.print",existing.org_unit_id)'),
            ('const cardMatch=path.match', 'const designFile=path.match', 'hasScopedPermission(env,user,"requests.print",row.org_unit_id)'),
        ]
        for start_marker,end_marker,guard in conditions:
            start=self.worker.index(start_marker)
            end=self.worker.index(end_marker,start)
            self.assertIn(guard,self.worker[start:end],start_marker)

    def test_scope_editor_displays_full_organization_paths(self):
        self.assertIn("function scopeUnitLabel(unit)", self.app)
        self.assertIn("parts.unshift(parent.name)", self.app)
        self.assertIn("scopeUnitLabel(u)", self.app)

    def test_scope_management_ui_is_present(self):
        for marker in ("scopeEditor", "scopePermission", "scopeOrgUnit", "addScopeGrant", "scopeRows"):
            self.assertIn(marker, self.html)
            self.assertIn(marker, self.app)
        self.assertIn('/scopes', self.app)

    def test_scope_migration_has_fk_and_unique_constraints(self):
        self.assertIn('REFERENCES users(id) ON DELETE CASCADE', self.migration)
        self.assertIn('REFERENCES org_units(id) ON DELETE CASCADE', self.migration)
        self.assertIn('UNIQUE(user_id, permission_key, org_unit_id)', self.migration)
        self.assertIn('REFERENCES user_permissions(user_id, permission_key) ON DELETE CASCADE', self.migration)


if __name__ == "__main__":
    unittest.main(verbosity=2)
