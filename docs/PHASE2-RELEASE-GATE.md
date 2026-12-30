# Phase 2 Employee Registry — Release Gate

## Included changes

- Staged employee and organization imports: preview, server-side validation, approval, cancellation, and audit logging.
- Employee assignment history with a dedicated transfer endpoint.
- Employee import requires a valid phone number and stores only a keyed HMAC of the national ID in staged payloads.
- Optional organizational path matching uses the complete sector / division / center / unit path. Ambiguous or unknown paths are rejected.
- Organization hierarchy is enforced consistently as sector → division → center → unit.
- Same-named units are allowed under different parents; duplicate siblings are rejected.
- Each import may contain up to 1,000 rows overall, but the Worker validates and persists at most 10 rows per request. The client uploads sequential chunks into one resumable batch, then finalizes and approves that batch. This keeps per-request CPU work bounded for the Workers Free 10 ms CPU limit while preserving one review/approval operation.
- Direct bulk employee import is disabled; imports must use the staged workflow.

## Database migrations

- `0010_phase_two_employee_data.sql`: provenance columns, import batches, import rows, assignment history, indexes, and initial history backfill.
- `0011_org_hierarchy_integrity.sql`: replaces older permissive hierarchy triggers with the canonical strict hierarchy and active employee assignment guards.

## Permission baseline

A newly migrated HR manager receives only employees.read, employees.write, and org.read. Badge review, printing, badge-condition changes, design management, and user administration require explicit per-user grants from the system administrator.

If any environment previously applied an older version of migration 0009 that granted broader HR permissions, inspect user_permissions before use. Do not automatically revoke all review/print grants: a system administrator may have intentionally delegated them to a specific account. Review and reconcile each account's grants explicitly.

## Required validation

The CI workflow must pass all of the following before the changes are considered ready:

1. JavaScript syntax checks for the Worker, PWA, and service worker.
2. Full SQLite migration replay from a clean database.
3. Schema and trigger integrity tests, including strict parent relationships, duplicate siblings, active-child protection, and employee assignment protection.
4. Runtime contract tests for staged import, phone validation, organization path resolution, and audited employee transfers.
5. Wrangler production and preview dry-run validation.

## Existing Cloudflare Staging database — do not migrate yet

The inspected Staging D1 database already contains the base badge, phone, push-notification, and integrity schema (objects corresponding to the earlier migrations), but its `d1_migrations` table was empty during inspection. This means the live schema and Wrangler migration history are not aligned; the exact migration provenance cannot be inferred from the empty history table alone.

Therefore, running the full Wrangler migration sequence against that existing database may attempt to add columns and objects that already exist. Do not run `wrangler d1 migrations apply` against the existing Staging database until its migration baseline is reconciled.

Preferred safe path:

1. Create a separate clean D1 database for the next Staging candidate.
2. Apply the complete migration sequence from a clean state.
3. Deploy the preview Worker against that database.
4. Run synthetic end-to-end tests for employee import, organization import, employee movement, badge request, approval, and printing.
5. Keep the existing Staging database unchanged until the new candidate passes and a tested rollback/export is available.

Production database and production deployment are out of scope for this branch and must remain untouched until explicit release approval.

## Latest automated validation — 2026-12-30

Release candidate commit: `6040261c1a9c02cefb6d74e369d7e1f39dcc738b`.

- Worker validation run #596 (`52786133523`): PASS.
- Security analysis run #174 (`52786133528`): PASS.
- CodeQL JavaScript analysis: PASS.
- Gitleaks secret scan: PASS.
- Wrangler production and Preview checks were dry-runs only. No deployment was performed.

The release branch currently contains 247 commits not yet merged to `main`. The latest `main` commit changes the employee-update route; its behavior overlaps with this branch. The release implementation retains the stricter Phase 2 invariant: changing an employee's organizational unit is rejected by the ordinary edit endpoint and must use the audited transfer endpoint. Reconcile this difference before merging; do not weaken the transfer-history invariant.

## Live Preview status

The automated CI checks do not prove that the Cloudflare Preview Worker is deployed or that its live D1/KV bindings and secrets are ready. The existing Staging D1 still has an empty migration ledger despite pre-existing application schema. No migration or deployment has been performed against it. A clean candidate D1, Preview deployment, read-only readiness smoke test, synthetic end-to-end test, and restore test remain release gates.
