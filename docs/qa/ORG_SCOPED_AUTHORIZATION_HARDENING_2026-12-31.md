# Organization-Scoped Authorization Hardening

**Date:** 2026-12-31  
**Branch:** `improve/ux-free-tier-optimization-2026-12-31`

## Root cause

Several badge-request routes checked only whether a user had a permission key. They did not consistently verify that the employee's organizational unit was within the user's assigned scope. A permission row alone is not sufficient authorization for a resource belonging to a particular health institution.

## Changes in this branch

- Request list: filters results to the recursive descendants of the user's `requests.read` scope. System administrators retain platform-wide visibility.
- Badge condition updates: require `badges.condition` scope for the employee's current organizational unit.
- Replacement requests: require `requests.review` scope for the original badge's employee.
- Request approval/rejection: require `requests.review` scope for the pending request's employee.
- Print-state transition: require `requests.print` scope for the employee's organizational unit.
- Badge card preview: require `requests.print` scope before returning employee data and print markup.
- Portrait retrieval: require `requests.read` scope before returning the private portrait.

The existing `hasScopedPermission` helper checks that the user has both the permission grant and a scope on the resource unit or one of its ancestors. A null organizational unit is denied for non-system administrators.

## Regression protection

`tests/test_org_scoped_badge_routes.cjs` asserts that each protected route calls the scoped authorization helper and that the request list applies a recursive scope filter. The Worker validation workflow runs this contract.

## Boundaries and remaining work

- This is static route-contract coverage, not a dynamic IDOR penetration test.
- Badge designs are currently global assets rather than organization-assigned resources. Their access model requires a separate governance decision before adding organization-specific design scope.
- Import preview/finalize/approve workflows remain system-administrator-only; they are not being opened to scoped HR users in this change.
- Audit and statistics endpoints need a separately defined aggregation policy before any non-system role is granted those permissions.
- Temporary delegation expiry/revocation, idempotency, pagination, and backup/restore drills remain separate hardening tasks.
- No Production D1/KV data was read or changed by this branch update. No Worker deployment was performed.

## Acceptance required

Before merge, run dynamic tests with at least two independent organizational trees and verify that a user scoped to tree A cannot list, read, change, replace, approve, print, or retrieve a portrait for a request in tree B. Also test null-unit records, moved employees, revoked permissions, and system-administrator access.
