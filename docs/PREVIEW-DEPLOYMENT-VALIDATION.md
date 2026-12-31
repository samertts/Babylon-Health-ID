# Preview deployment validation — 2026-12-31

## Deployment correction
The deployed `babylon-health-id-preview` Worker was found bound to the wrong D1 database.
Its D1 binding was corrected to the dedicated Preview database:
- `babylon-health-id-preview-v1`
- Database ID: `6cbec402-c018-4c2a-992c-e16942cf7a94`

The Preview KV namespace remains `babylon-health-files-preview-v1`.
Existing Preview secret bindings were preserved and verified after the settings update.
Production resources were not modified.

## Remote Preview database verification
A read-only query against the dedicated Preview D1 database confirmed:
- All 16 migrations (`0001_initial.sql` through `0016_admin_totp_mfa.sql`) are recorded as applied.
- Required core tables exist, including `users`, `employees`, `org_units`, `badge_requests`, `import_batches`, `import_batch_rows`, `user_permissions`, `user_permission_scopes`, and `employee_unit_history`.
- The following test-sensitive tables were empty at verification time: users, employees, org_units, badge_requests, import_batches, import_batch_rows, user_permissions, user_permission_scopes, employee_unit_history.
- No employee or account records were inserted or modified during this verification.

## CI and deployment gate
The push-triggered workflow run for this revision completed:
- `validate`: success, including JavaScript/OCR checks, migration replay, regression suite, and Production/Preview Wrangler dry-runs.
- `security`: success, including CodeQL and Gitleaks.
- `deploy-preview`: blocked at the credential precondition because the GitHub Actions secret `CLOUDFLARE_API_TOKEN` is not configured. The remote migration, source deployment, and HTTP health/setup smoke tests were skipped.

A successful dry-run does not establish that the deployed Worker source matches the branch. The settings correction is verified separately; full source deployment is not yet verified.

## Remaining release acceptance criteria
These require a functioning deployed Preview and synthetic test identities:
- Cross-organization employee and HR permission denial.
- Cross-organization private employee-photo denial, including direct object URL attempts.
- Employee read/write/import/move authorization.
- Synthetic Excel staged import, approval, cancellation/rollback, and audit trail.
- Offline UI operation and safe synchronization after reconnection.
- Real HTTP health and setup smoke tests after deployment.

Static CI and a successful Wrangler dry-run are not substitutes for these runtime tests.
Production must remain unchanged until the Preview gate passes.
