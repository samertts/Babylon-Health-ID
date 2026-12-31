# تقرير التدقيق التقني العميق — Babylon Health ID
# Deep Technical Audit — Babylon Health ID

**تاريخ المراجعة / Review date:** 2026-12-31  
**المستودع / Repository:** samertts/Babylon-Health-ID  
**النطاق / Scope:** Source code, Firebase/FCM integration, Cloudflare Worker configuration, Production D1 schema metadata and aggregate counts, CI checks.  
**حدود المراجعة / Limits:** Read-only Production database inspection. No Production employee, badge, permission, or file records were modified. No Production deployment or migration was performed.

## 1. الخلاصة التنفيذية / Executive summary

The system has a sound baseline architecture for a lightweight Iraqi public-sector badge portal: Cloudflare Worker + D1 + KV, server-side permissions, scoped HR access, PWA shell, and optional Firebase Web Push. However, the evidence does **not** support declaring Stable v1.0 or claiming 99% operational reliability.

Confirmed blockers and high-priority gaps:
0. **Critical data-residency mismatch:** Production D1 reports running_in_region=EEUR and jurisdiction=null. This is not Iraq-hosted and is not locked to an approved Iraqi jurisdiction. Cloudflare D1 currently has no Middle East location hint or Iraq jurisdiction.
1. PWA install prompt handling was coupled to a lazily loaded push module, so the install event could be missed and the install button could remain unavailable.
2. Previously registered devices did not reliably reattach the foreground FCM listener after a page reload.
3. Device revocation accepted only the FCM token and did not prove the employee identity at the endpoint.
4. Firebase Analytics consent integration had an incorrect setConsent call signature and the restrictive CSP did not allow Google Analytics collection hosts. Both were corrected in the separate Analytics PR branch, pending CI and review.
5. Analytics consent had no user-facing withdrawal control.
6. Production migration history and repository migration files are not a one-to-one match. Production contains a legacy migration ledger entry that is absent from the current repository file list; do not replay or rewrite Production migrations without reconciliation.
7. FCM delivery is awaited inside the user-facing request/review path. External Google latency can therefore increase badge workflow response times.
8. Push-token encryption has no key-version/rotation mechanism. Replacing the encryption secret without a controlled re-encryption procedure makes existing stored tokens undecryptable.
9. The private file store is bound to Workers KV, whose Free plan has a 1 GB account/namespace storage limit and eventually-consistent reads; this is a scaling and lifecycle risk for employee portraits and badge artwork.
10. D1 Free has a 500 MB per-database ceiling, 5 GB total account storage, and daily row-read/write quotas; D1 processes each database serially, so production capacity must be load-tested rather than inferred from a small dataset.
11. Offline mode currently caches only the application shell and OCR runtime; API requests are deliberately not cached, and there is no IndexedDB outbox or background synchronization. This does not satisfy full offline transaction processing.
12. Independent backup export and restore drills, MFA for administrators, and real-device acceptance remain incomplete.

## 2. Changes implemented in this audit branch

- Moved PWA install-prompt capture into the always-loaded application script; it no longer depends on importing Firebase Messaging first.
- Restored foreground FCM listener initialization after reload, only when the browser already granted notification permission. No new permission prompt is shown.
- Foreground messages now use the service worker showNotification path instead of the Notification constructor.
- Device revocation now requires a fresh short-lived employee verification token and updates only a token belonging to that verified employee.
- Added regression tests for these contracts.

These changes are in a review branch and are **not deployed to Production**. The PR #89 branch Preview has been deployed with isolated D1/KV and Firebase Analytics configuration; its exact deployment URL is https://3ac5122f-babylon-health-id.fetphash.workers.dev. Browser-level validation remains outstanding.

## 3. Production observations (aggregate only)

At the time of review:
- One administrator account and one employee record exist.
- Nineteen organizational units exist.
- No badge requests, FCM subscriptions, push logs, or import batches exist.
- No delegated permission scopes or delegated permission rows exist.

These counts mean the database schema is present, but employee onboarding, badge issuance, delegated HR scope behavior, and live FCM delivery have not been proven through actual operational records. No personal row values were read for this audit.

Production schema inspection found the expected application tables and integrity triggers, plus both employee_org_history and employee_unit_history. Current application code uses employee_unit_history; the older table appears to be a legacy artifact and needs an explicit retention/reconciliation decision. Schema metadata and aggregate counts were inspected, but SQLite integrity_check and foreign_key_check could not be executed: the D1 query API rejected those PRAGMAs as unauthorized. Therefore database physical/foreign-key integrity is not certified by this review.

## 4. Findings and required remediation

| Priority | Finding | Impact | Recommended remediation | Status |
|---|---|---|---|---|
| Critical | Production employee data is stored outside Iraq | D1 reports EEUR with no jurisdiction lock; Cloudflare D1 does not offer an Iraq/Middle East jurisdiction. This may conflict with public-sector data residency and sovereignty requirements | Obtain written approval from the Iraqi data owner/security authority, or migrate sensitive records and files to an approved Iraqi data center. Keep only non-sensitive static delivery at the edge. Do not migrate until the target and legal basis are approved | Blocker |
| Critical | No independent restore drill demonstrated | A backup that cannot be restored is not a recovery control | Export D1 and KV separately, encrypt and store outside the operational account, restore to isolated resources, compare row counts and object hashes | Open |
| High | Administrator MFA not enforced | Password compromise can expose the entire employee registry and badge system | Add MFA for system administrators; require re-authentication for sensitive actions; define recovery codes and break-glass process | Open |
| High | FCM send is synchronous in request/review handlers | Google API latency can delay user actions and increase Worker timeout risk | Introduce a transactional outbox; dispatch with ctx.waitUntil or a retryable queue; keep request/approval commit independent from push delivery | Open |
| High | Encryption key rotation is not versioned | Secret rotation can make all stored FCM tokens unreadable | Add key_version, versioned key bindings, decrypt-old/encrypt-new rotation procedure, and a tested rollback path before enabling real subscriptions | Open |
| High | Production migration ledger differs from repository migrations | A fresh replay may not reproduce the exact production schema history | Freeze applied migrations; record a schema fingerprint; add a documented baseline/reconciliation migration for new environments; never delete or rename applied migration files | Open |
| High | HR delegated access has not been exercised with real scoped accounts | Scope mistakes can cause overexposure or unusable HR accounts | Create synthetic HR accounts in Preview, assign a test subtree, test every read/write endpoint, and run cross-sector denial tests | Open |
| High | Private employee images and badge files use Workers KV | Free KV storage is limited to 1 GB and is eventually consistent; file growth or cross-region updates may exceed limits or show stale content | Keep KV for small settings/cache only; plan a private R2 migration with per-object authorization, content hashes, metadata, versioned copy, dual-read verification, and rollback | Open |
| High | D1 Free capacity and throughput may not meet Directorate-wide load | Free D1 has 500 MB per database, 5 GB total account storage, daily row-read/write quotas, and per-database serialized query execution | Benchmark realistic employee, audit, import, and request workloads; optimize indexes/batching; define upgrade or sharding plan before Directorate-wide rollout | Open |
| Medium | Analytics consent withdrawal is not yet deployed | Users need a persistent way to change a previous consent choice | PR #89 now adds a persistent privacy control, collection disable, denied consent persistence, and sanitized page views; complete CI and browser network validation before merge | In review |
| Medium | FCM device cap is checked before insert | Concurrent registrations can race past the five-device limit | Move the limit check into one conditional SQL write/transaction and test concurrent registrations | Open |
| High | Offline mode is presentation-only, not operational | The PWA caches the shell and OCR assets, but login, verification, upload, and saves require the server; there is no offline transaction queue | Define offline-allowed workflows; add encrypted IndexedDB drafts/outbox, client-generated idempotency keys, server deduplication, explicit pending/confirmed states, retry/backoff, conflict handling, and device-data expiry. Never label a queued draft as an officially received request | Open |
| Medium | Push revocation and device state are not fully discoverable after reload | Employees may not know which device is registered | Add a verified device-status endpoint and show registered/disabled state after employee verification | Open |
| Medium | Badge expiry trigger uses SQLite UTC date | Around Baghdad midnight, DB trigger and application date logic can disagree | Align trigger comparison with Asia/Baghdad date (UTC+3) through a new migration and add boundary tests | Open |
| Medium | Legacy employee history table remains beside the canonical table | Future developers may write to the wrong history model | Confirm no live reads/writes depend on the legacy table; archive or deprecate through a reviewed migration | Open |
| Low | Public badge verification accepts a legacy 10-hex format | Older identifiers have less entropy than the current 20-hex format | Preserve legacy verification only for issued legacy badges; require 20 hex for all new badge numbers | Review |
| Low | Several explicit unique indexes duplicate UNIQUE table constraints | Duplicate indexes add storage and write amplification without improving uniqueness | Reconcile migration history, then remove redundant employee_number, national_id_hash, and push token indexes in a reviewed migration; retain the implicit UNIQUE indexes | Open |

## 5. Firebase / Analytics status

- Worker Firebase web configuration and VAPID settings are present as bindings.
- Production D1 contains push subscription schema, but currently has no registered devices.
- FCM sender credentials and token-encryption bindings exist, but real-device delivery has not been demonstrated.
- The Analytics implementation is in PR #89 and is not part of Production main. The PR branch includes the corrected Firebase consent API, consent withdrawal control, consent-safe page-view initialization, separate Analytics/FCM readiness, CSP allowances for gtag and Analytics endpoints, and regression tests.
- Initial Worker Previews lacked Firebase web configuration, so Analytics could not initialize. The preview template and PR #89 preview deployment were updated with Firebase web config and VAPID only. The preview uses isolated D1/KV resources; FCM sender credentials and token-encryption secrets were deliberately omitted, keeping live push sending disabled in Preview.
- The Auth Domain value was configured using the conventional project default but is not a readiness dependency because this integration does not use Firebase Auth. Verify it only before adding Firebase Authentication.
- The Analytics UI still needs a clear consent-withdrawal path.
- Do not send employee names, national IDs, job numbers, phone numbers, portraits, badge numbers, request IDs, or verification tokens to Analytics.

## 6. Data and operational safety

- Cloudflare D1 remains the system of record. Do not migrate employee identity data into Firebase.
- Do not run Production migrations, rewrite the migration ledger, or deploy audit branches before isolated Preview validation.
- Do not use real employee records for security or load tests; use synthetic data.
- Define RPO/RTO with the Directorate before promising recovery objectives.
- Validate camera capture, image upload, print scaling, front/back alignment, and QR scanning on actual Android and desktop devices.
- Run load tests with synthetic data and measure p50/p95/p99 latency, error rate, Worker CPU, D1 query latency, and recovery time before setting reliability targets.
- For object storage sizing, calculate employee_count × average_compressed_portrait_size + design/logo/archive sizes; compare the result and monthly operations with the KV and R2 free-tier ceilings before choosing a migration window.

## 7. Release gate

Stable v1.0 should remain blocked until:
1. All open High/Critical findings are closed or formally risk-accepted by the Directorate data owner.
2. Worker validation, Gitleaks, and CodeQL are green on the exact merge commit.
3. Preview tests cover anonymous, system-admin, HR scoped, out-of-scope, revoked, and expired sessions.
4. Backup and restore are demonstrated on isolated D1 and KV resources.
5. Employee-to-request-to-approval-to-print-to-public-QR flow passes with synthetic data.
6. Offline drafts can be created, encrypted locally, queued, safely replayed without duplicates, and reconciled after reconnect; pending local drafts are never mistaken for server-confirmed requests.
7. FCM registration, foreground/background delivery, revocation, and invalid-token cleanup pass on authorized physical devices.
8. Analytics accept/reject/revoke behavior is verified by network inspection and Firebase DebugView.
9. No sensitive employee data is emitted to analytics, browser caches, URLs, or logs.

**Conclusion:** The application architecture is viable, but the current hosting choice is not proven suitable for Iraqi public-sector personal data. Production D1 is in Eastern Europe, not Iraq. Resolve data-residency approval or move sensitive data to an approved Iraqi facility before a wider rollout. Continue with isolated Preview hardening; preserve Production data and secrets; do not claim full Firebase or badge workflow acceptance until physical-device tests pass.

## 8. External platform constraints / حدود المنصات الخارجية

- The production D1 metadata was queried directly: running_in_region is EEUR and jurisdiction is null. Cloudflare D1 location documentation says the Middle East location hint is not supported and supported jurisdiction locks are EU, US, and FedRAMP; none is Iraq. This is a critical sovereignty decision for employee identity data. See https://developers.cloudflare.com/d1/configuration/data-location/.
- Cloudflare R2 jurisdiction restrictions currently support EU, US, and FedRAMP, not Iraq. A move from KV to R2 improves object consistency and capacity but does not solve Iraqi data residency. See https://developers.cloudflare.com/r2/reference/data-location/.

- Cloudflare Workers KV Free currently lists 1 GB storage per account/namespace, 100,000 reads/day, and 1,000 writes/day; KV is eventually consistent and may expose stale values across locations. See https://developers.cloudflare.com/kv/platform/limits/ and https://developers.cloudflare.com/kv/concepts/how-kv-works/.
- Cloudflare R2 Standard currently includes a monthly free tier of 10 GB-month storage, 1 million Class A operations, 10 million Class B operations, and free egress. It is the more suitable object store for private portraits and badge artwork, subject to the included quotas and any overage charges. See https://developers.cloudflare.com/r2/pricing/.
- Cloudflare D1 Free currently lists a 500 MB maximum per database, 5 GB account storage, 5 million rows read/day, and 100,000 rows written/day. Each database serializes query execution, so throughput is constrained by query duration and queueing. See https://developers.cloudflare.com/d1/platform/limits/ and https://developers.cloudflare.com/d1/platform/pricing/.


## 8. Preview and CI deployment findings — verified after the initial audit

- The current `main` commit `cc4fc9429343eb5519344fc9238b9220e3214fe7` passed Worker validation and Security analysis; the static Pages deployment also passed.
- The same commit's isolated Preview deployment workflow failed because the GitHub Actions environment supplied an empty `CLOUDFLARE_API_TOKEN`. The workflow log explicitly reports that Wrangler cannot authenticate in non-interactive mode. This is an infrastructure credential/configuration blocker, not a source-code test failure.
- The deployed `babylon-health-id-preview` Worker currently has its `DB` binding pointed at `babylon-health-id-phase4-test` (`3e362eb2-c21f-409d-9e01-e269bc40db8f`). The checked-in `wrangler.toml` Preview environment instead specifies `babylon-health-id-preview-v1` (`6cbec402-c018-4c2a-992c-e16942cf7a94`). This live binding drift means the deployed Preview Worker is not using the configured Preview candidate database.
- The intended Preview candidate D1 database has all 13 migrations recorded (0001–0013), 19 application tables, and zero employee records, badge requests, push subscriptions, or import batches. The candidate database is therefore schema-initialized and contains no employee test data.
- The Preview Worker has no Firebase web config or FCM sender bindings. This is acceptable for the core portal Preview only if push is explicitly treated as disabled; push acceptance must use a separately configured, authorized test environment.
- The Preview Worker settings currently expose only the existing secret *binding names*; no secret values were read. Do not copy Production secrets to Preview.

### Required Preview correction

1. Restore a dedicated GitHub Actions Cloudflare API token as the repository secret `CLOUDFLARE_API_TOKEN`, restricted to the minimum Workers Scripts Write and read permissions needed for Preview deployment and the relevant account.
2. Deploy from a commit whose Worker validation and security checks passed.
3. Ensure the deployment uses the checked-in Preview environment and binds D1 to `6cbec402-c018-4c2a-992c-e16942cf7a94` and KV to `0abe74f1ebeb48cc8dc5b6734891a381`.
4. Run read-only `/api/health` and `/api/setup/status` smoke checks and verify the response indicates schema readiness and private storage availability.
5. Keep Preview deployment separate from Production; do not run Production migrations or change Production bindings.

### CI status interpretation

- PR #90 has successful Worker validation and Security analysis on earlier commits; the current head must be checked again after its latest notification-navigation hardening commit.
- PR #89 has successful Worker validation and Security analysis on commit `2a3d752e8e1eb2d0df5a9b5227e1eabee5de56ac`; the subsequent commit must be validated separately.
- Never infer a current green state from an earlier successful commit.
