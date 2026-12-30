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


## Isolated Cloudflare Preview — 2026-12-30

A separate Preview environment has now been provisioned without changing the Production Worker or its resources.

- Preview Worker: `babylon-health-id-preview`
- Preview D1: `babylon-health-id-preview-v1` (`6cbec402-c018-4c2a-992c-e16942cf7a94`)
- Preview KV: `babylon-health-files-preview-v1` (`0abe74f1ebeb48cc8dc5b6734891a381`)
- Preview URL: `https://babylon-health-id-preview.fetphash.workers.dev`
- Version-specific URL: `https://afc0d574-babylon-health-id-preview.fetphash.workers.dev`

The new Preview D1 was created empty, then migrations `0001_initial.sql` through `0011_org_hierarchy_integrity.sql` were applied in order. The migration ledger contains 11 entries. Required Phase 2 tables, indexes, and triggers are present. User, employee, organizational-unit, badge-request, and import tables contain zero records after verification.

Synthetic D1 checks passed:
- A valid sector → division → center → unit chain and a synthetic employee could be created.
- Inserting an import row after the batch was staged was rejected by `trg_import_batch_rows_preparing`.
- Invalid hierarchy parent assignment was rejected by `trg_org_units_insert_parent`.
- Duplicate pending badge request was rejected by the unique pending-request index.
- Deactivating a unit assigned to an active employee was rejected by `trg_org_units_update_parent`.
- A second pending badge request after approval of an active badge was rejected by `trg_badge_request_no_existing_active_badge`.
- A synthetic approved badge transitioned to `printed` with one audit row; replaying the same print transition made no additional change and created no duplicate audit row. The synthetic employee, badge request, and audit row were removed afterward.
- All synthetic records were removed; final application-table counts are zero.

The Preview Worker was deployed with the matching Worker source and all ten public asset files. It has isolated D1/KV bindings, independent random Preview secrets, and Workers Logs/Traces enabled. Cloudflare's resource diagram confirms the deployment and the Preview bindings.

**Live HTTP readiness remains unverified:** the available external browser fetch path could not open the `workers.dev` URL. Run `scripts/preview-smoke.ps1` from Windows PowerShell 5.1 to verify `/api/health` and `/api/setup/status`. No real employee data, Production database changes, or Production deployment were performed.


## Latest hardening and verification update — 2026-12-30 16:31 UTC

- Reconciled the two newer `main` commits without adopting a second, competing employee-history table. The existing `employee_unit_history` model remains canonical; normal employee editing cannot change organizational assignment, and the dedicated move endpoint records history and audit.
- Integrated atomic, idempotent badge-print status transition and audit insertion. Repeated print confirmation does not create another audit event or send another push notification. Printing is rejected unless the badge is approved, active, and not expired in Baghdad local date.
- Added `tests/test_badge_print_atomicity.py` to prevent regression.
- Corrected the Preview D1 ID in `wrangler.toml` to the clean candidate actually migrated through 0011. The older `babylon-health-id-phase4-test` database is not used by the active Preview binding because its schema provenance was not cleanly established.
- Refreshed the deployed Preview Worker from the current release-branch source at commit `4788d07c9634ae320535ca12fbb47517214f8db8`; static assets were retained, secret bindings were retained, and query-string redaction is enabled.
- Worker validation run #627: **PASS** (JavaScript syntax, permission/UI contract checks, full migration replay, schema/regression tests, and Production/Preview Wrangler dry-runs).
- Security analysis run #205: pending at the time of this note.

The Preview deployment is confirmed by Cloudflare's API. Live HTTP responses from `/api/health` and `/api/setup/status` are still not independently confirmed because the available external browser path cannot access `workers.dev`. No Production Worker, Production D1, or Production KV resource was changed.


- Security analysis run #209: **PASS** (CodeQL JavaScript analysis and Gitleaks secret scan).
- The latest Preview version was refreshed at 2026-12-30 16:33 UTC; the current version-specific URL is `https://afc0d574-babylon-health-id-preview.fetphash.workers.dev`. The stable Preview host remains `https://babylon-health-id-preview.fetphash.workers.dev`.
- A new random Preview-only first-admin bootstrap secret was configured and delivered to the project owner through the private project conversation. It is not stored in the repository or documentation. Rotate it after the initial administrator is created.
