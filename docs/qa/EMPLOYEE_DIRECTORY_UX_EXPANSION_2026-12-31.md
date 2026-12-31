# Employee Directory UX Expansion

**Date:** 2026-12-31  
**Branch:** `improve/ux-free-tier-optimization-2026-12-31`

## Delivered interface changes

- Consistent compact navigation glyphs for HR and system-administration sections. Glyphs are decorative; visible link text and accessible navigation labels remain authoritative.
- Employee directory is rendered from one bounded server-returned page; the browser does not download the full directory.
- Search is submitted to the API across employee number, name, job title, and organizational unit.
- Active/inactive and organizational-unit filters are applied by the API.
- Server-calculated totals and active/inactive counts reflect the full filtered result set, not merely the visible page.
- Page size is bounded to 25, 50, or 100 records.
- Keyset pagination uses case-insensitive full-name ordering and employee ID as a stable tie-breaker.
- CSV export and print view contain only the current page and exclude national ID and phone number.
- Existing edit, activate/deactivate, move, history, and staged Excel import actions are retained.

## Data minimization and export safety

- National ID and phone number are deliberately excluded from directory CSV and print output.
- CSV cells beginning with spreadsheet formula trigger characters (=, +, -, @, tab, carriage return) are prefixed with an apostrophe.
- CSV uses a UTF-8 BOM and CRLF line endings for common spreadsheet compatibility.
- The print window clears its opener reference before staff rows are written.

## API and database contract

- `GET /api/hr/employees` validates status and unit filters and bounds page size.
- Cursor input is length-bounded and validated for the expected name/ID structure.
- Recursive organizational scope is retained in both count and page queries.
- A page query requests one extra row to determine whether a next cursor exists.
- Migration `0014_employee_directory_indexes.sql` adds indexes for name/ID ordering and organizational/status filter paths.
- CSV/print are explicitly page-scoped; there is no claim that they export the entire filtered directory.

## Scale acceptance

The operating estimate supplied by the project owner is approximately 5,000 employees now and approximately 57,000 within six months. This is a planning estimate, not a verified live database count.

The architecture avoids a 57,000-row browser payload. However, this is not proof that the target load or latency has been achieved. Search currently uses substring matching with SQLite `instr(lower(...))`, and filtered totals may scan many rows. The indexes may help ordering and filters but do not make arbitrary substring search indexable.

Before production rollout, run representative D1 tests with 5k and 57k synthetic records (no real personal data), inspect `EXPLAIN QUERY PLAN`, measure p50/p95 for first page, next page, filtered counts, and common searches, and test concurrent HR users. If latency is unacceptable, introduce a normalized search-key/prefix strategy or another measured search design without weakening privacy or authorization.

## Validation status

- Added Python contract tests for bounded keyset pagination, database-side filters, scoped count/page queries, indexes, and page-scoped UI actions.
- Added `tests/test_employee_directory_scale.py`, which seeds 57,000 synthetic records in local SQLite, checks a full cursor walk for duplicates/missing rows, validates a filter/count path, inspects the ordering query plan, and reports a non-gating local p95 smoke timing. This is not a Cloudflare D1 benchmark or production capacity certification.
- Updated the PWA/UI contract test to reflect server-side pagination and CSV encoding requirements.
- Latest-head CI must be checked before declaring the branch validated.
- Physical device tests, real camera/OCR accuracy, QR scanning, CR80 print calibration, backup/restore drills, and dynamic cross-organization authorization tests remain separate acceptance gates.
- No production deployment, production database mutation, or merge is authorized by this change.
