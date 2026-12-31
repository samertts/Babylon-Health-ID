# Badge operator delegated role

## Purpose

The `badge_operator` profile is separate from `hr_manager`. It is intended for a staff member responsible for badge request processing within an explicitly assigned organizational subtree.

## Permission boundary

The profile can receive only:

- `requests.read`
- `requests.review`
- `requests.print`
- `badges.condition`

It cannot receive employee-registry write access, organization administration, design approval, branding, audit administration, statistics, account management, or system-admin privileges.

Each granted permission must have at least one active organizational scope. A scope on a parent organization includes its descendants, but not sibling organizations. A request without an employee organization is not visible to delegated users.

## Storage compatibility

The existing `users.role` constraint is not rebuilt. Badge operators are stored as `hr_manager` in that legacy column and receive an explicit `badge_operator` profile row in `user_role_profiles`. Runtime session and account-list queries resolve the effective role from that profile. Existing HR manager rows are not backfilled or modified.

## Deployment order

1. Back up the target D1 database and verify a restore in an isolated database.
2. Apply `migrations/0015_badge_operator_profile.sql`.
3. Deploy the compatible Worker and UI to Preview.
4. Create a synthetic badge-operator account in Preview.
5. Assign only the four badge permissions and a test organizational subtree.
6. Verify request listing, review, print, condition updates, portrait access, and card rendering inside scope.
7. Attempt the same operations against a sibling organization and confirm non-enumerating denial.
8. Promote only after automated and two-account isolation tests pass.

Do not apply this migration to Production until the Preview restore, migration, and authorization gates have passed.
