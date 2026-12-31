# Preview deployment validation — 2026-12-31

## Deployment correction
The deployed `babylon-health-id-preview` Worker was found bound to the wrong D1 database.
Its D1 binding was corrected to the dedicated, clean Preview database:
- `babylon-health-id-preview-v1`
- Database ID: `6cbec402-c018-4c2a-992c-e16942cf7a94`

The Preview KV namespace remains `babylon-health-files-preview-v1`.
Existing Preview secret bindings were preserved and verified after the settings update.
Production resources were not modified.

## Release gate
This commit intentionally triggers `.github/workflows/rc-preview-gated.yml`.
That workflow must complete validation, security analysis, apply migrations to Preview only,
deploy the named Preview environment, and pass read-only health/setup smoke tests.

## Acceptance criteria still requiring live authenticated test accounts
- Cross-organization employee and HR permission denial.
- Cross-organization private employee-photo denial.
- Employee read/write/import/move authorization.
- Synthetic Excel staged import, approval, cancellation/rollback, and audit trail.
- Offline UI operation and safe synchronization after reconnection.

Static CI and a successful Wrangler dry-run are not substitutes for these runtime tests.
