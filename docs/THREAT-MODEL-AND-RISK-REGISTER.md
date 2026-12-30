# Babylon Health ID — Threat Model & Risk Register

Scope: pilot for Sector Al-Hashimiyah; employee registry, organizational hierarchy, identity verification, badge requests/designs/printing, admin accounts, audit and file storage.

## Risk register

| ID | Risk / failure mode | Severity | Prevention / current treatment | Residual state |
|---|---|---:|---|---|
| R-01 | Duplicate employee number or national identity | Critical | D1 unique constraints; HMAC national-ID matching; spreadsheet preview detects duplicate numbers | New writes protected; live data cleanup scan required |
| R-02 | Employee attached to wrong, inactive or structurally invalid unit | Critical | Migration 0003 triggers validate parent type, active parent, duplicate siblings, cycles and active employee assignments | Protected after migration; existing data scan required |
| R-03 | Duplicate imports / retry after partial network failure | High | Preview, row validation, explicit confirmation and partial-failure report; same-file retry blocked | Partial: no atomic bulk import or durable import-job ledger |
| R-04 | Spreadsheet column mismatch, hidden rows, wrong sheet, formulas or date coercion | High | Header aliases, first-sheet parser, size/row limits, preview | Sheet selection, formula policy and server-side staging absent |
| R-05 | Concurrent imports create duplicates | High | Database uniqueness and constraints reject duplicates | No import idempotency key or resumable job |
| R-06 | Login account created for person absent from approved registry | High | Employee import does not create login accounts | Formal identity-to-account binding and provisioning workflow required |
| R-07 | Unauthorized HR changes or privilege escalation | Critical | API role checks, admin-only organization/design/account operations, audit events | Roles are coarse; no facility-scoped authorization or delegated approval |
| R-08 | Compromised admin account | Critical | Password hashing, rate limits, session expiry, account disable/revoke | MFA, recovery process and privileged-action reauthentication absent |
| R-09 | Employee enumeration / brute-force identity verification | High | HMAC matching, failure counters, generic errors, throttling | Distributed attack and timing tests required |
| R-10 | National ID exposure in browser, logs or files | Critical | No ID-card image upload; HMAC in D1; no national-ID field in employee list | Browser receives entered ID; third-party scripts/analytics must be restricted |
| R-11 | Employee photo leak or public object access | Critical | Private KV keys, authenticated photo route, no-store responses, image signature checks | KV is not ideal durable sensitive-object storage; private R2, access logs and restore required |
| R-12 | Malformed/oversized image upload | High | MIME + magic-byte validation, byte limits, bounded stream reads | Canonicalization, EXIF removal and malware scanning absent |
| R-13 | Orphaned photo/design/logo objects after DB failure | High | Compensation deletes newly uploaded objects after D1 failure | KV delete failure may orphan objects; reconciliation job absent |
| R-14 | Loss of photos/designs due to KV limits or deletion | Critical | Storage binding required by readiness | No verified backup/restore or cross-site backup |
| R-15 | Unapproved/stale badge design used | High | Requests select approved active design | Historical request does not snapshot design revision/content |
| R-16 | Badge duplication or collision | High | Unique random badge number and unique DB index | No signed QR / offline verification |
| R-17 | Wrong badge printed for wrong employee | Critical | Print route checks request status and employee active state | Human dual-check and print-job reconciliation absent |
| R-18 | Badge remains valid after transfer, termination or loss | Critical | Inactive employees cannot be approved/printed | Revoke/suspend/lost/damaged states are now recorded; reissue workflow and independently verifiable public status remain outstanding |
| R-19 | Expiry not enforced consistently | High | Expiry persisted and printed as 2027-12-31 | No scheduled expiry state or controlled validity lookup |
| R-20 | Employee edited while old request pending | High | Print loads current employee record | No immutable employee snapshot/version on request |
| R-21 | Organizational rename/restructure loses historical placement | High | Hierarchy constraints protect new relationships | No effective-dated history or bulk transfer impact preview |
| R-22 | Audit altered/unavailable after admin compromise | Critical | Important mutations and audit rows share D1 batches | Same writable DB; no external append-only export or hash chain |
| R-23 | D1 outage, wrong binding or missing migration | Critical | Health/setup readiness checks required tables/indexes; CI validates migrations | Live bindings/migration state still need verification |
| R-24 | Backup restore fails or DB/files become inconsistent | Critical | No verified restore procedure yet | Mandatory restore drill and paired DB/object backup |
| R-25 | PWA offline cache exposes employee/request data | Critical | Service worker caches public shell only; excludes API | Downloaded print output and device policy remain risks |
| R-26 | Stale service worker runs old admin UI | High | Network-first static shell and versioned cache | Rollback and client update telemetry not tested |
| R-27 | Lists silently truncate records | High | Employees capped at 1000; requests capped at 500 | Cursor pagination, filters and visible truncation warning required |
| R-28 | DB growth / slow audit and search | Medium | Operational indexes and cleanup for transient records | Retention policy, query plans and load tests required |
| R-29 | Print clipping, color mismatch or duplex misalignment | High | CSS page size 54×86mm | PVC/desktop printer calibration not performed |
| R-30 | Printed/PDF badge copied or retained after expiry | High | API data not cached publicly | Physical revocation, secure disposal and print-station policy required |
| R-31 | Single administrator unavailable/locked out | High | HR account management exists | Two-admin recovery and break-glass process absent |
| R-32 | Cross-sector leakage during expansion | Critical | Current pilot uses broad roles | Tenant/facility scope and row-level authorization required before expansion |

## Database controls added

Migration 0003 adds database-level controls against invalid parent-child types, missing parents, hierarchy cycles, duplicate sibling names, deactivation of units with active children or assigned active employees, and assigning active employees to inactive/missing units.

Migration 0004 adds unique badge numbers and explicit expiry dates, backfills existing requests, and indexes expiry. New badge requests receive a random BHID badge number and expiry 2027-12-31; print output displays both. Badge-photo submissions are rate-limited.

## Production gates — do not waive

1. Apply migrations 0002, 0003 and 0004 to staging first, validate, then production only after backup and approval.
2. Run read-only integrity scans for duplicate employee numbers/ID hashes, duplicate sibling units, missing parents, invalid parent kinds, orphaned storage keys and invalid request references.
3. Verify production secrets and bindings. Never send secrets in chat or commit them.
4. Move sensitive portraits/designs to private durable storage with lifecycle and backup; verify restore using synthetic objects.
5. Complete D1 + object-store restore drill and record RPO/RTO.
6. Implement badge revoke/lost/damaged/reissue and validity lookup before operational rollout.
7. Implement import staging, idempotency, resumable jobs and atomic commit for large batches.
8. Implement MFA or approved second factor for system administrators and two-admin recovery.
9. Implement scoped roles and approval separation before expanding beyond the pilot sector.
10. Test approved PVC/desktop printer models with physical measurements and duplex/color validation.
11. Run browser/device security, accessibility, load, concurrency and failure-injection tests.
12. Approve retention, privacy notice, lawful access, audit retention and incident response with the health authority.

## Proposed operating targets

- Availability: 99.5% monthly for pilot, excluding planned maintenance; measure using external probes.
- RPO: <= 24 hours until a stronger approved backup design exists.
- RTO: <= 4 hours for pilot.
- Critical administrative actions: 100% audit coverage.
- Employee uniqueness and hierarchy integrity: 100% DB-enforced.
- No national ID or portrait in logs, analytics or public caches.
- Every production deployment: migrations verified, backup confirmed, rollback plan recorded.
- No real employee data until mandatory production gates are signed off.

These are proposed targets, not measured service guarantees.

## Follow-up implementation — migration 0005

Migration 0005 adds a constrained badge lifecycle state (active, suspended, revoked, lost, damaged) and an effective-dated employee organizational assignment history. Deactivating an employee through the HR API suspends active badges in the same D1 batch; reactivation deliberately does not reactivate badges automatically. System administrators can set a badge to suspended/revoked/lost/damaged, with an audit event. Printing is blocked when the badge is not active or is past its expiry date. HR and system administrators can retrieve up to 200 employee assignment history events.

Remaining limits: reissue is not yet a dedicated workflow; history rows currently identify the system trigger rather than reliably attributing the acting HR user; employee lifecycle events need a formal reason code and supporting administrative reference; QR verification and cryptographic signatures are not yet implemented.
