# Independent Deep Audit — Babylon Health ID

**Audit date:** 2026-12-31  
**Baseline:** `main` at the audit start; changes in this audit are isolated to `audit/independent-hardening-2026-12-31`.  
**Safety boundary:** No Production Worker deployment, no Production D1/KV writes, no merge, and no destructive operation.

## Scope and evidence

Reviewed the current Worker source, Wrangler bindings, migrations 0012–0013, worker-validation workflow, static Pages workflow, and existing OCR/print contract tests. This is a repository/configuration audit, not a full penetration test or physical acceptance test. Cloudflare Production resources were not modified.

## Fix implemented in this branch

### AUD-001 — Baghdad-local date consistency for badge validity

- **Severity:** High (correctness and lifecycle integrity).
- **Root cause:** Public status validation used Asia/Baghdad, but request creation and replacement guards used SQLite `date('now')` (UTC). Replacement pre-check also used JavaScript UTC ISO date. Different endpoints could therefore disagree around Iraq's local date boundary.
- **Fix:** Added a single `baghdadToday()` helper and applied it to request eligibility, conflict classification, and replacement eligibility. SQL comparisons now bind the same Baghdad-local date; no UTC date-only comparison remains in the Worker.
- **Regression evidence:** Added `test_all_badge_expiry_guards_use_baghdad_local_date` to `tests/test_badge_print_pages.py`.
- **Status:** Code and regression test committed to this audit branch. CI execution is pending PR workflow; no claim of passing runtime tests until CI reports it.

## Confirmed controls

- Passwords are PBKDF2-SHA-256 hashed with per-account random salt; session cookies are HttpOnly, Secure, SameSite=Strict, and server-side session hashes are stored.
- Mutating routes require same-origin Origin validation; request bodies and image uploads have explicit size bounds and MIME plus file-signature checks.
- Employee identity hashes use a server-side pepper; push tokens are encrypted with AES-GCM.
- Public badge status response returns validity/status and expiry only; it does not return employee name, phone, national ID, or organization.
- Badge request creation consumes a one-time verification token and creates the request in a D1 batch; database triggers/indexes are part of the expected schema readiness checks.
- Employee moves use stable employee IDs, require a reason, and write employee-unit history (verified in the route implementation).
- Import staging validates rows and supports cancellation of unapproved imports; import workflow is currently explicitly restricted to system_admin.
- PWA service worker does not cache API responses or identity-card images; OCR assets use a dedicated allowlist cache.

## Open gaps found — not silently represented as fixed

### Critical / High

1. **Organizational hierarchy is incomplete for the requested government model.** Current schema/API models `sector`, `division`, `center`, `unit`; there is no explicit Ministry / Health Directorate level. The data model must be extended through a migration and tested against current records before it can represent multi-directorate Iraqi deployment.
2. **Authorization is not consistently organization-scoped across all domains.** Employee create/move paths check organizational scope, but request listing and badge-condition/replacement routes are permission-based without a resource-scope predicate. Delegated users granted request permissions may therefore see or change requests outside their organization. This needs a carefully designed scope model for request, print, design and audit permissions, plus IDOR tests. It was not changed in this audit because doing so safely requires role/permission policy decisions and complete route coverage.
3. **Temporary delegation expiry and automatic account review are absent from the inspected permission-scope migration.** Scope grants have no expiry/revocation metadata beyond deleting/replacing rows; no expiry worker or inactive-account review process was evidenced.
4. **Production/Preview drift and migration ledger reconciliation remain release blockers** from the prior infrastructure audit. No database was changed. In particular, do not apply migrations to Production until the missing historical migration is reconciled and a tested restore exists.
5. **No demonstrated end-to-end backup/restore drill for D1 + KV.** D1 time-travel bookmarks are not proof of a successful restore. RPO/RTO cannot honestly be certified yet.
6. **No physical acceptance evidence** for camera/OCR, QR scans, CR80 duplex alignment, or real printer behavior. A4/A3 remains a separate unvalidated workflow.

### Medium

7. **Pagination and bounded query strategy are incomplete.** Several administrative endpoints use fixed limits (for example 500 requests and 1,000 unassigned employees) without cursor pagination. Other list endpoints need systematic review for bounded queries and scoped filters.
8. **Observability is incomplete.** Error responses can include request IDs, but successful requests do not have a consistently propagated trace ID. Alert routing for authorization anomalies, failed backups, quotas, and repeated failures was not evidenced.
9. **PWA deployment compatibility needs a release strategy.** The Pages workflow checks out a development branch rather than main. It must not be assumed to publish the current Worker application. Service-worker upgrade/rollback behavior needs multi-version browser testing.
10. **Design history is retained as rows, but governance is limited.** Approval activates one design globally; per-institution design assignment and immutable version/effective-date history need an explicit model.
11. **No idempotency key contract for all sensitive mutations.** One-time verification tokens and unique constraints protect some flows, but retries after network loss need consistent idempotency semantics across create, approve, replacement, import-finalize, and print confirmation.
12. **Security verification is not equivalent to OWASP coverage.** Existing static checks and contract tests do not establish practical CSRF/XSS/SQLi/IDOR/upload/abuse resistance. Dedicated dynamic tests are still required.

### Low / Improvement

13. **Cost and free-tier capacity are not certified by code review.** Establish measured baseline and alert thresholds for D1 rows/storage/queries, KV storage/operations, Worker CPU, and outbound Firebase use before multi-sector rollout.
14. **Bilingual RTL/LTR and accessibility need a route-by-route browser matrix**, including generated print pages, import errors, offline states, and screen-reader keyboard flows.

## Required next implementation sequence

1. Define the Iraqi organization hierarchy and migration mapping (Ministry → Directorate → Sector → Facility → Division/Unit as approved), with immutable IDs and historical parent relationships.
2. Define a permission matrix by role, organization scope, resource, action, and expiry. Add time-bounded delegation, revocation, and inactive-account review with audit trails.
3. Add scoped authorization to every request/badge/design/audit/statistics route; include negative IDOR tests for cross-sector and cross-directorate access.
4. Add pagination/cursor contracts and query-plan/index tests for all large lists.
5. Add idempotency keys and conflict/version checks for concurrent updates and network retries.
6. Reconcile D1 migration history in isolated databases, then perform a D1 + KV restore drill in an isolated account/database.
7. Repair Pages/preview CI wiring without changing production resources; bind every deployment to a Git commit SHA.
8. Run browser/device, penetration, load, offline/reconnect, and physical print acceptance tests.

## Measurable release gates

| Gate | Required evidence | Current status |
|---|---|---|
| Worker unit/contract tests | CI green on audit branch | Pending |
| Migration reproducibility | Clean DB migration + schema reconciliation | Partial; production ledger drift unresolved |
| Cross-org authorization | Automated negative IDOR tests for every resource route | Not demonstrated |
| Backup recovery | Successful isolated D1 + KV restore with measured RPO/RTO | Not demonstrated |
| Performance | Load profile with p95 latency, error rate, and resource quotas | Not measured |
| Offline/reconnect | No lost/duplicated operations in browser E2E | Not demonstrated |
| Physical badge | CR80 dimensions, duplex alignment, QR scan on target printers | Not demonstrated |
| Camera/OCR | Supported-device matrix and authorized accuracy report | Not demonstrated |
| Security | Dynamic OWASP/API tests and secret scan green | Partial; prior Firebase PR secret-scan issue remains separate |
| Deployment provenance | Production Worker version linked to exact protected-main SHA | Not demonstrated |

## RPO / RTO proposal (targets, not measured commitments)

- **Initial pilot target:** RPO ≤ 24 hours and RTO ≤ 8 hours, contingent on daily verified backups and an isolated restore drill.
- **After operational maturity:** RPO ≤ 1 hour and RTO ≤ 4 hours, contingent on automated frequent backups, monitored restore readiness, and tested failover procedures.
- Do not publish these as achieved service levels until measured in drills.

## Overall conclusion

The repository contains useful baseline controls, but the evidence does not support government-wide production readiness. The most important unresolved risk is cross-organization authorization for request/badge operations, followed by missing time-bounded delegation, hierarchy completeness, migration/backup recovery evidence, and real-device acceptance. This audit branch contains one concrete date-consistency fix and its regression test; all other gaps remain explicitly open rather than being masked by documentation or passing CI.
