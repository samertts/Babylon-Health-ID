# Badge operator delegated role

The `badge_operator` profile is separate from `hr_manager` and is intended for staff who process badge requests within an explicitly assigned organizational subtree.

## Permission boundary

The profile can receive only `requests.read`, `requests.review`, `requests.print`, and `badges.condition`. It cannot administer employee records, organization structure, designs, branding, audit, statistics, accounts, or the platform.

Each granted permission requires an explicit organizational scope. A parent scope includes descendants but not sibling organizations. Requests with no employee organizational unit are not visible to delegated users.

## Storage compatibility

The legacy `users.role` CHECK constraint is not rebuilt. Badge operators retain the legacy storage role `hr_manager` and receive an explicit `badge_operator` profile row. Runtime session and account-list queries resolve the effective role from that profile. Existing HR manager records are not backfilled or modified.

## Deployment order

1. Back up the target D1 database and verify restoration in an isolated database.
2. Apply `migrations/0015_badge_operator_profile.sql`.
3. Deploy the compatible Worker and UI to Preview.
4. Create a synthetic badge-operator account in Preview and assign only its allowed permissions plus a test organizational subtree.
5. Verify listing, review, print, condition changes, portrait access, and card rendering within scope.
6. Attempt the same operations against a sibling organization and verify non-enumerating denial.
7. Promote only after automated checks and two-account isolation tests pass.

Do not apply this migration to Production until the Preview restore, migration, and authorization gates have passed.
