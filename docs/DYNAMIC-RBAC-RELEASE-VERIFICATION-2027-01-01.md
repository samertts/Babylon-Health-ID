# Dynamic RBAC and scoped badge operations — verification

## Review status — 2027-01-02

**Working branch:** `finalization/stable-v1-release-hardening-2027-01-01`  
**PR:** #111 (Draft)  
**Release decision:** Not approved for Stable v1 or Production deployment.

The implementation described below is present on the isolated finalization branch. The newest CI run must pass on the exact current head before treating this code as validated. Earlier CI success on a different commit is not evidence for the current head.

## Implemented on the branch

### Dynamic role administration

- `GET /api/admin/roles` and `PUT /api/admin/users/:id/role` are restricted to `system_admin`.
- The administration page `/roles-admin.html` is linked from the main admin dashboard.
- The page displays each account's current dynamic role before an administrator can replace it.
- Reassigning the same role is disabled; changing a role requires an explicit confirmation and is audited.
- Dynamic roles cannot grant `users.manage`, and the system administrator role cannot be delegated or changed through this interface.
- The HR storage role remains `hr_manager`. Its default effective permission set is the exact registry set: `employees.read`, `employees.write`, and `org.read`.

### Dedicated badge operator profile

- The system-managed `badge_operator` role has the exact permission set `requests.read`, `requests.review`, `requests.print`, and `badges.condition`.
- The role may only be assigned to an HR storage account, and its assignment also creates the `user_role_profiles.profile_key='badge_operator'` profile required by the schema.
- Effective permission checks require the active role assignment, the matching role permission, and the dedicated profile. Direct legacy permission rows do not bypass that profile gate.
- The role editor only offers the exact supported HR and badge-operator permission sets; it does not expose other system-managed roles as assignable choices.
- Changing an account away from `badge_operator` removes the profile and its badge workflow scopes.

### Explicit organizational scopes

- Each permission is separately scoped to an active organizational unit in `user_permission_scopes`; role assignment alone does not create organization-wide access.
- The administrator permission editor displays and manages the four badge workflow scopes separately from the three HR registry permissions.
- Scope replacement revalidates the current user, active role, profile, permission, and organizational unit inside the D1 batch. A stale permission produces a constraint failure rather than storing a latent scope.
- The badge request list is filtered to the descendants of units granted for `requests.read`.
- Badge condition changes, review/replacement, private request-photo reads, print-state transitions, and badge-card access check the matching permission and employee organizational scope.
- Employee edit, status, and unit-move writes use conditional SQL predicates tied to the organization checked during authorization; associated audit/history writes are conditional on the mutation succeeding.

## Automated evidence added

SQLite-backed contract tests use synthetic users, units, roles, and badge requests to cover:

- effective role permissions with and without the dedicated profile;
- consistency between effective permission checks and the permission lists returned to the UI;
- scope insertion when the role is valid and rejection when the profile is removed before persistence;
- separate request visibility for two synthetic organizational branches;
- explicit scope guards on badge photo, review, replacement, condition, and print endpoints;
- stale organizational scope on employee update/status/move operations;
- current role display and role assignment UI contracts.

These tests are useful regression evidence but are not a substitute for route-level tests against the deployed Preview Worker and its D1 binding.

## Remaining acceptance gates

- Run and retain a successful Worker validation result for the exact finalization head after the latest changes.
- Execute cross-organization API reads and writes against an isolated Preview deployment using synthetic accounts in at least two organizational branches.
- Prove that import, organizational, employee-history, badge, private-file, notification, and reporting paths do not cross scopes.
- Reconcile and clean-replay migration history in an isolated database. Production's legacy migration ledger requires a separate, evidence-based upgrade plan; do not replay it by guessing.
- Complete MFA recovery, FCM outbox/retry and key-rotation acceptance, encrypted backup/restore, storage/privacy review, camera/OCR device tests, and physical badge print acceptance.

## Operational boundary

No Production Worker deployment, Production D1 migration, Production data mutation, or employee-data access is part of this branch work. PR #111 remains Draft. Do not merge, deploy, or tag Stable v1 until every release gate has reproducible evidence.
