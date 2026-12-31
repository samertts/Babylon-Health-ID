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

    def test_scope_grants_are_admin_only_and_limited_to_catalogued_permissions(self):
        start = self.worker.index('const userScopes=path.match')
        end = self.worker.index('const userUpdate=path.match', start)
        route = self.worker[start:end]
        self.assertIn('user.role!=="system_admin"', route)
        self.assertIn('key==="users.manage"||!Object.prototype.hasOwnProperty.call(PERMISSION_CATALOG,key)||!unitId', route)
        self.assertIn('hasPermission(env,target,key)', route)
        self.assertIn('scope_requires_existing_permission_and_active_unit', route)
        self.assertIn('user_permission_scopes', route)
        self.assertIn('user_scopes_replaced', route)

    def test_dynamic_role_grants_never_delegate_platform_administration(self):
        start = self.worker.index('async function hasPermission')
        end = self.worker.index('async function requirePermission', start)
        policy = self.worker[start:end]
        self.assertLess(policy.index('if(key==="users.manage")return false;'), policy.index('const roleGrant='))
        self.assertIn('role_permissions', policy)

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
