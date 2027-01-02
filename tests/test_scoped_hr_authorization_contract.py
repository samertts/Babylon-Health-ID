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
        self.assertIn('["employees.read","employees.write","org.read"].includes(key)', route)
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
        self.assertIn('target.role==="hr_manager"?["employees.read","employees.write","org.read"]', role_routes)
        self.assertIn("ON CONFLICT(user_id) DO UPDATE SET role_id=excluded.role_id", role_routes)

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
