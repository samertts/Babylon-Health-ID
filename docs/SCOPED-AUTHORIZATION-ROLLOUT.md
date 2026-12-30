# Scoped authorization rollout

## Implemented in this change
- Adds explicit per-user, per-permission organizational subtree grants.
- Adds recursive ancestor-based scope checks; missing/null organization scope fails closed for delegated users.
- Restricts employee list, create, update, status, move, and history access to granted subtrees.
- Restricts unassigned employee registry to system administrators.
- Adds system-admin-only GET/PUT API endpoints at `/api/admin/users/:id/scopes`.
- Restricts import preview/finalize/list/detail/cancel/approve to system administrators until imports carry and validate a scope root.
- Filters the organization tree to assigned scope roots and descendants.
- Keeps system administrator access unchanged.

## Important operational limitation
The existing browser UI does not yet expose scope assignment controls. System administrators can assign scopes through the authenticated API endpoint, but the HR workflow must not be enabled for delegated accounts until the UI is added and tested. Existing HR permission grants are deliberately not backfilled with global scopes. Those accounts will lose employee access until an administrator explicitly assigns scopes.

## Not included / release gates
- Scope enforcement for every badge request, print, design, audit, statistics, branding, and organization mutation route.
- Scope-aware employee/org import approval.
- UI for managing scope assignments.
- Live Preview migration and cross-scope HTTP integration tests.
- Production migration and deployment.
- Backup/restore drill and Firebase configuration verification.

This is a staged security hardening change, not a declaration that all authorization surfaces are complete.
