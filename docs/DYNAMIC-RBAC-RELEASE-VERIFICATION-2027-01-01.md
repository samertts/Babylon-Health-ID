# Dynamic RBAC release verification

## Verified on 2027-01-01

- GitHub Actions run `53155176541` completed with conclusion `success` on the finalization branch.
- The workflow completed JavaScript syntax checks, delegated permission route/UI hook checks, D1 migration SQL validation, schema integrity tests, and Wrangler production/preview dry-runs.
- Migration `0017_dynamic_rbac_registry_review.sql` defines `user_role_assignments.user_id` as the primary key. The role assignment API's `ON CONFLICT(user_id)` target therefore matches the declared schema.
- Migration `0023_dynamic_role_scopes.sql` retains the explicit per-user permission scope model and its unique constraint on `(user_id, permission_key, org_unit_id)`.

## Remaining work

- The dynamic role API is present, but the administrative browser UI for listing and assigning dynamic roles is not yet implemented.
- Existing contract tests are static source assertions; they do not replace D1-backed API integration tests or cross-organization authorization tests.
- Do not treat this verification as Stable v1 approval. Tenant isolation, MFA/key rotation, backup/restore, Preview E2E, data-residency review, camera/OCR validation, and physical print validation remain release gates.
- Keep PR #111 in Draft and do not merge or deploy Production until all release gates have reproducible evidence.
