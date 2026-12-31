# Employee Directory UX Expansion

**Date:** 2026-12-31  
**Branch:** `improve/ux-free-tier-optimization-2026-12-31`

## Delivered interface changes

- Consistent compact navigation glyphs for HR and system-administration sections. Glyphs are decorative; visible link text and accessible navigation labels remain authoritative.
- Employee directory summary counts for the records returned by the current API response.
- Client-side search across employee number, name, job title, and organizational unit.
- Client-side status and organizational-unit filters.
- CSV export of filtered employee number, name, job title, unit, and status only.
- Print view of filtered directory rows.
- Existing edit, activate/deactivate, move, history, and staged Excel import actions are retained.

## Data minimization and export safety

- National ID and phone number are deliberately excluded from directory CSV and print output.
- CSV cells beginning with spreadsheet formula trigger characters (=, +, -, @, tab, carriage return) are prefixed with an apostrophe to reduce formula injection risk.
- CSV uses UTF-8 BOM and CRLF line endings for common spreadsheet compatibility.
- The print window clears its opener reference before staff rows are written.

## Known limit

The current `GET /api/hr/employees` endpoint returns at most 1,000 rows. All new counters, filters, CSV exports, and print views operate only on those returned rows. The interface explicitly discloses this cap. This change does not claim complete directory coverage above 1,000 records and does not replace cursor pagination.

## Validation

- Added contract assertions for navigation icons, directory filters, metrics, CSV export, print view, formula-injection mitigation, mobile layout, and the 1,000-row disclosure.
- CI run 935 executed before the final follow-up commits. JavaScript syntax and earlier UI contract checks passed, but the schema test suite failed because an existing portrait-access test still expected the old unscoped SQL query. The test was updated to assert the new organization-scoped join and authorization guard.
- A new CI result for the latest head commit is not yet available; do not mark this branch as fully validated until the full Worker validation workflow passes.
- No production deployment, production database mutation, or merge was performed.
