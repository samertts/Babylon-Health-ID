# Requested administration and data-integrity hardening — 2026-12-31

## Organization tree preview
The organization editor now renders the active hierarchy and a separate draft hierarchy. Editing a unit, changing its parent, or entering a new unit name updates the draft preview before the administrator saves. The preview is a client-side representation of the current permitted organization data; it does not write to D1.

## Employee import: add only new records
The server is authoritative. For each staged employee row:
- Normalize the employee number and calculate the keyed national-ID HMAC.
- If both identifiers already match the same employee, mark the row as skipped with a warning. The approval INSERT excludes skipped rows.
- If only one identifier exists, or the identifiers match different employees, block the row as an identity conflict. Do not silently update or merge existing employee records.
- Duplicate identifiers inside the workbook or across chunks are blocking errors.
- Only non-skipped rows create employee-unit history.
- The result reports inserted and skipped counts.

The employees table already has a unique national-ID HMAC constraint. Migration 0016 adds a case-insensitive unique employee-number index. The migration is fail-closed: if existing employee numbers collide after lower(trim()), the migration fails. Resolve duplicates through a documented HR reconciliation before applying it; do not auto-delete or merge staff.

## Deletion and retention semantics
- Employee hard deletion remains system-admin-only and restricted to inactive records without badge or organizational-movement history. The employee row is deleted first; dependent push subscriptions/logs cascade only if that guarded delete succeeds.
- Issued badges are revoked by setting the terminal replaced/revoked condition and retaining the badge request, QR verification result, replacement chain, and audit log. No hard-delete action is offered for issued badges.
- User accounts are first deactivated and their sessions revoked. A separate permanent-delete action is available only for inactive HR accounts with no audit actor history and no grants issued by that account. Accounts with historical references remain archived to preserve accountability.
- Designs can be archived and only permanently deleted when unused; official-logo replacement cleans up the previous object after the new reference commits.

## Preview binding reconciliation
The deployed Preview Worker was observed bound to D1 database UUID 3e362eb2-c21f-409d-9e01-e269bc40db8f (babylon-health-id-phase4-test), while the repository config pointed to 6cbec402-c018-4c2a-992c-e16942cf7a94 (babylon-health-id-preview-v1). The checked-in Wrangler preview binding now points to the database actually bound to the deployed Preview Worker. This removes configuration drift but does not apply migrations or redeploy the Worker.

The bound phase4-test database initially had 11 migration ledger rows and no employee or organization records. A D1 SQL export was completed before changes. Migrations 0012–0016 were then applied in order and recorded in the ledger. The resulting ledger has 16 rows; required organization triggers, employee-directory indexes, workplace column, and verification-token purpose column were verified. The Worker binding and Wrangler preview config both point to this same isolated database. The Worker itself has not been redeployed; preview deployment and end-to-end route checks remain required.

## Production migration ledger
Production had a historical ledger entry named 0004_badge_number_and_print_requirements.sql, absent from the repository. Production also showed 0 case-insensitive employee-number duplicate groups and 0 duplicate national-ID HMAC groups at audit time. This does not reconstruct the missing migration's exact SQL. Compare production table_info/index/trigger definitions with a clean migration build, recover the original migration from repository history or deployment artifacts, and add a matching historical file only when its exact effect is established. Never reset the ledger or replay a guessed migration.

## D1 scale test
A disposable D1 database was created solely for synthetic testing, populated with 57,000 generated employee-like records, and deleted after test completion. No real staff data was copied.
- 10 filtered-count samples: SQL duration 52.18–76.62 ms.
- 10 page queries (51 rows): SQL duration 0.18–1.09 ms.
- EXPLAIN QUERY PLAN used idx_employees_directory_name_id.
- Synthetic SQLite CI smoke test remains separate from this D1 benchmark.
These are sequential D1 SQL timings, not Worker end-to-end latency, concurrent load, or a guarantee for all query shapes. A separate concurrency test is still required.

A second live D1 run on 2026-12-31 created a disposable database, generated exactly 57,000 synthetic rows using SQL (no real employee data), and measured 10 count queries, 10 first-page queries, and 10 mixed concurrent requests:
- Filtered count SQL duration: 0.4578–0.7471 ms (observed p95 0.7471 ms).
- 51-row page SQL duration: 0.2945–0.6375 ms (observed p95 0.6375 ms).
- Ten mixed concurrent requests: observed p95 1.4174 ms.
- Query plan used the covering `idx_employees_directory_name_id` index.
- The disposable benchmark database was deleted after measurement.
These are Cloudflare D1 SQL-engine timings from one region and one synthetic dataset. They do not include Worker network/serialization/auth latency, multiple geographic regions, or sustained high concurrency. They are not an SLA.

## Backup and restore evidence
On the disposable benchmark D1 database, a Time Travel bookmark was captured, a sentinel row inserted, the database restored to the bookmark, and the test verified 57,000 synthetic rows remained and the sentinel was absent. This validates D1 Time Travel restore mechanics on the isolated Preview D1 database: a pre-test bookmark was captured, a sentinel table/row was created, the database was restored, and the sentinel table was absent while all 16 migration ledger entries remained. A production D1 SQL export was also completed and its export artifact generated, but no production restore was attempted. KV object backup/restore remains unproven; production KV objects were not read, modified, or restored.

## Physical acceptance still required
No physical phone camera, identity card, PVC printer, paper printer, or QR scanner was available. Therefore no claim of physical acceptance is made. Execute docs/qa/CAMERA_OCR_ACCEPTANCE_PROTOCOL.md on representative Android devices and actual printer models; capture test outcomes without committing identity-card images or real employee PII.

## Cross-organization test scope
A two-tree SQL integration test verifies recursive scope expansion and denies cross-tree reads/writes. This is a useful regression check for the actual CTE logic, but it is not a full HTTP route-level IDOR test with authenticated Worker requests. That stronger integration test remains a release gate.
