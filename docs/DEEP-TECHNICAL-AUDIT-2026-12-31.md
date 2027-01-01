# تقرير التدقيق التقني العميق — Al-Hashimiyah Sector Badge Platform
# Deep Technical Audit — Al-Hashimiyah Sector Badge Platform

**تاريخ المراجعة / Review date:** 2026-12-31 
**المستودع / Repository:** samertts/Babylon-Health-ID 
**النطاق / Scope:** Source code, Firebase/FCM integration, Cloudflare Worker configuration, Production D1 schema metadata and aggregate counts, CI checks. 
**حدود المراجعة / Limits:** Read-only Production database inspection. No Production employee, badge, permission, or file records were modified. No Production deployment or migration was performed.

## 1. الخلاصة التنفيذية / Executive summary

The system has a sound baseline architecture for a lightweight Iraqi public-sector badge portal: Cloudflare Worker + D1 + KV, server-side permissions, scoped HR access, PWA shell, and optional Firebase Web Push. However, the evidence does **not** support declaring Stable v1.0 or claiming 99% operational reliability.

Confirmed blockers and high-priority gaps:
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
11. Independent backup export and restore drills, MFA for administrators, and real-device acceptance remain incomplete.

## 2. Changes implemented in this audit branch

- Moved PWA install-prompt capture into the always-loaded application script; it no longer depends on importing Firebase Messaging first.
- Restored foreground FCM listener initialization after reload, only when the browser already granted notification permission. No new permission prompt is shown.
- Foreground messages now use the service worker showNotification path instead of the Notification constructor.
- Device revocation now requires a fresh short-lived employee verification token and updates only a token belonging to that verified employee.
- Added regression tests for these contracts.

These changes are in a review branch and are **not deployed**.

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
| Critical | No independent restore drill demonstrated | A backup that cannot be restored is not a recovery control | Export D1 and KV separately, encrypt and store outside the operational account, restore to isolated resources, compare row counts and object hashes | Open |
| High | Administrator MFA not enforced | Password compromise can expose the entire employee registry and badge system | Add MFA for system administrators; require re-authentication for sensitive actions; define recovery codes and break-glass process | Open |
| High | FCM send is synchronous in request/review handlers | Google API latency can delay user actions and increase Worker timeout risk | Introduce a transactional outbox; dispatch with ctx.waitUntil or a retryable queue; keep request/approval commit independent from push delivery | Open |
| High | Encryption key rotation is not versioned | Secret rotation can make all stored FCM tokens unreadable | Add key_version, versioned key bindings, decrypt-old/encrypt-new rotation procedure, and a tested rollback path before enabling real subscriptions | Open |
| High | Production migration ledger differs from repository migrations | A fresh replay may not reproduce the exact production schema history | Freeze applied migrations; record a schema fingerprint; add a documented baseline/reconciliation migration for new environments; never delete or rename applied migration files | Open |
| High | HR delegated access has not been exercised with real scoped accounts | Scope mistakes can cause overexposure or unusable HR accounts | Create synthetic HR accounts in Preview, assign a test subtree, test every read/write endpoint, and run cross-sector denial tests | Open |
| High | Private employee images and badge files use Workers KV | Free KV storage is limited to 1 GB and is eventually consistent; file growth or cross-region updates may exceed limits or show stale content | Keep KV for small settings/cache only; plan a private R2 migration with per-object authorization, content hashes, metadata, versioned copy, dual-read verification, and rollback | Open |
| High | D1 Free capacity and throughput may not meet Directorate-wide load | Free D1 has 500 MB per database, 5 GB total account storage, daily row-read/write quotas, and per-database serialized query execution | Benchmark realistic employee, audit, import, and request workloads; optimize indexes/batching; define upgrade or sharding plan before Directorate-wide rollout | Open |
| Medium | Analytics consent withdrawal is not yet deployed | Users need a persistent way to change a previous consent choice | RC candidate adds persistent privacy controls, collection disable, denied consent persistence, and sanitized page views; complete browser network validation before deployment | Fixed in RC branch; not deployed |
| Medium | FCM device cap was checked before insert | Concurrent registrations could race past the five-device limit | RC candidate moves the cap check into the conditional D1 INSERT and adds SQLite tests for the fifth/sixth device and inactive/expired verification | Fixed in RC branch; Production open |
| Medium | Push revocation and device state are not fully discoverable after reload | Employees may not know which device is registered | Add a verified device-status endpoint and show registered/disabled state after employee verification | Open |
| Medium | Badge expiry trigger used SQLite UTC date | Around Baghdad midnight, DB trigger and application date logic could disagree | RC candidate adds migration 0014 using date('now','+3 hours') plus four simulated-boundary tests; not applied to Production | Fixed in RC branch; Production open |
| Medium | Legacy employee history table remains beside the canonical table | Future developers may write to the wrong history model | Confirm no live reads/writes depend on the legacy table; archive or deprecate through a reviewed migration | Open |
| Low | Public badge verification accepts a legacy 10-hex format | Older identifiers have less entropy than the current 20-hex format | Preserve legacy verification only for issued legacy badges; require 20 hex for all new badge numbers | Review |
| Low | Several explicit unique indexes duplicate UNIQUE table constraints | Duplicate indexes add storage and write amplification without improving uniqueness | Reconcile migration history, then remove redundant employee_number, national_id_hash, and push token indexes in a reviewed migration; retain the implicit UNIQUE indexes | Open |

## 5. Firebase / Analytics status

- Worker Firebase web configuration and VAPID settings are present as bindings.
- Production D1 contains push subscription schema, but currently has no registered devices.
- FCM sender credentials and token-encryption bindings exist, but real-device delivery has not been demonstrated.
- The Analytics implementation is in PR #89 and is not part of Production main. The PR branch includes the corrected Firebase consent API, consent withdrawal control, consent-safe page-view initialization, separate Analytics/FCM readiness, CSP allowances for gtag and Analytics endpoints, and regression tests.
- The Auth Domain value was configured using the conventional project default but is not a readiness dependency because this integration does not use Firebase Auth. Verify it only before adding Firebase Authentication.
- The RC candidate now includes a persistent Analytics privacy control with consent withdrawal and collection disable. Browser network inspection and Firebase DebugView remain unverified; the feature is not deployed.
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
6. FCM registration, foreground/background delivery, revocation, and invalid-token cleanup pass on authorized physical devices.
7. Analytics accept/reject/revoke behavior is verified by network inspection and Firebase DebugView.
8. No sensitive employee data is emitted to analytics, browser caches, URLs, or logs.

**Conclusion:** The architecture is viable, but production readiness is not established. Continue with isolated Preview hardening; preserve Production data and secrets; do not claim full Firebase or badge workflow acceptance until physical-device tests pass.

## 8. External platform constraints / حدود المنصات الخارجية

- Cloudflare Workers KV Free currently lists 1 GB storage per account/namespace, 100,000 reads/day, and 1,000 writes/day; KV is eventually consistent and may expose stale values across locations. See https://developers.cloudflare.com/kv/platform/limits/ and https://developers.cloudflare.com/kv/concepts/how-kv-works/.
- Cloudflare R2 Standard currently includes a monthly free tier of 10 GB-month storage, 1 million Class A operations, 10 million Class B operations, and free egress. It is the more suitable object store for private portraits and badge artwork, subject to the included quotas and any overage charges. See https://developers.cloudflare.com/r2/pricing/.
- Cloudflare D1 Free currently lists a 500 MB maximum per database, 5 GB account storage, 5 million rows read/day, and 100,000 rows written/day. Each database serializes query execution, so throughput is constrained by query duration and queueing. See https://developers.cloudflare.com/d1/platform/limits/ and https://developers.cloudflare.com/d1/platform/pricing/.


## 9. Preview and CI deployment findings — verified after the initial audit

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

- Consolidated RC PR #92 head 25ec2ff21bc829e97e62aed540780530ca128444: Worker validation, Workers Build, CodeQL, CodeQL JavaScript analysis, and Gitleaks all completed successfully.
- The exact head passed 162 Python regression tests, OCR contract, Baghdad-date runtime, image-metadata sanitization runtime checks, D1 migration/schema validation, and Wrangler Production/Preview dry-runs.
- The gated RC Preview workflow passed validation and security on this exact head. Its deploy-preview job failed at the explicit credential preflight because CLOUDFLARE_API_TOKEN is empty; the log confirms no Preview deployment or migration was attempted.
- Never infer a current green state from an earlier successful commit.


## 10. Additional verified release-candidate evidence

- Production D1's migration ledger contains 16 recorded entries. One entry (0004_badge_number_and_print_requirements.sql) does not exist in the current repository migration directory. The current Preview ledger also lacks two repository files (0002_operational_indexes.sql and 0003_employee_org_history.sql), which the gated RC Preview workflow will apply after validation. Production must not be reset or replayed from the repository's migration files.
- The intended Preview D1 candidate has 13 recorded migrations (0001–0013), 19 tables, and no employee, badge request, active push subscription, or import-batch rows.
- The production D1 read-only inventory returned 37 named indexes. At least three named unique indexes duplicate uniqueness already declared in table definitions (employee_number, national_id_hash, and the renamed FCM token column). Do not drop them until schema provenance is reconciled and a backup/restore drill succeeds.
- R2 is not enabled on the Cloudflare account; the R2 bucket-list API returned the explicit platform response that R2 must first be enabled in the Dashboard. No independent object backup target is therefore available in the inspected account.
- Attempts to run D1 PRAGMA integrity_check and the table-valued integrity-check function were rejected by the available D1 query interface. Schema metadata and aggregate counts were read successfully, but physical SQLite integrity and full foreign-key integrity are not certified.
- The Preview Worker runtime could not be reached through the available browser/web path, so /api/health and /api/setup/status were not executed against the deployed Preview hostname. The D1 candidate's schema and ledger were checked directly through Cloudflare's D1 read-only interface.
- The RC branch's current automated Worker validation passed 162 Python tests plus OCR, Baghdad-date and image-sanitization Node contract tests; D1 migration/schema validation and both Wrangler dry-runs passed. CodeQL, CodeQL JavaScript analysis, Workers Build, and Gitleaks passed on head 25ec2ff21bc829e97e62aed540780530ca128444.

- RC candidate adds migration 0014 to align badge expiry triggers with Baghdad local date and four SQLite boundary tests. This migration has not been applied to Preview or Production; Production remains unchanged.


## 11. Further hardening added to the RC candidate

- Firebase Analytics and FCM Messaging now share the same default Firebase app instance. This avoids duplicate-app initialization when both modules load concurrently or in different order. A regression test covers the shared-app contract.
- FCM registration now enforces the five-device cap in the same conditional D1 INSERT/UPSERT statement, rather than a separate COUNT followed by INSERT. The regression suite exercises the fifth and sixth registrations and rejects inactive/expired verification.
- The application and database expiry guards now use Asia/Baghdad local date consistently. RC candidate adds a shared baghdadToday() helper, binds the local date into request/replacement SQL, and adds migration 0014 to align the two D1 triggers. Runtime tests simulate the UTC/Baghdad midnight boundary; the migration is not applied to Production.
- Image upload previously relied on the browser canvas worker to remove EXIF metadata. A direct API client could bypass that client-side transformation. RC candidate now strips JPEG EXIF/XMP/IPTC/comment segments, PNG eXIf/text/time chunks, and WebP EXIF/XMP/IPTC chunks on the server before storing portraits, logos, or design images. Synthetic JPEG/PNG/WebP tests verify removal. Production remains on the old code until an approved release.
- PWA shell refresh now catches background network failures and keeps the last known-good cached shell instead of leaving an unhandled rejected fetch promise.
- Production Worker Observability is disabled; invocation logs are enabled at 10% sampling, traces are disabled, and Logpush has no configured destination. This is insufficient evidence for incident diagnosis at scale. Preview Observability is enabled with full log sampling and 10% trace sampling.
- Password hashing uses PBKDF2-HMAC-SHA256 at 100,000 iterations because the Worker WebCrypto implementation enforces that ceiling. Keep strong password policy and rate limits; consider WebAuthn/MFA or a reviewed password-hashing service if the platform changes. Do not increase iterations blindly and cause Worker CPU exhaustion.
- KV is eventually consistent and its Free limits are 1 GB storage, 100,000 reads/day, and 1,000 writes/day. D1 Free limits include 500 MB per database, 5 GB per account, 5 million rows read/day, 100,000 rows written/day, and 1,000 queries per Worker invocation; each D1 database processes queries serially. Capacity/load tests are required before scaling beyond a small pilot.

- Read-only pragma_foreign_key_check returned zero violations in both Production and the intended Preview D1 database. The separate pragma_integrity_check interface was rejected, so full physical SQLite integrity remains uncertified.


## 12. Critical data-residency finding — Iraq

- Cloudflare's live D1 metadata reports Production database running_in_region = EEUR (Eastern Europe), jurisdiction = null. The intended Preview D1 reports WEUR (Western Europe), jurisdiction = null. These are direct account API observations; no employee row values were read.
- Cloudflare's current D1 data-location documentation lists only EU, US, and FedRAMP jurisdictions. Its primary-location hints do not include the Middle East. A jurisdiction is immutable after database creation. Workers KV is globally cached and is not a data-residency guarantee; R2 jurisdiction options also do not include Iraq.
- Therefore the existing Cloudflare deployment is not an in-Iraq data-residency deployment. This is a Critical release blocker if Iraqi government policy or the Directorate requires employee identity data, portraits, audit records, or badge records to remain within Iraq.
- Do not load additional real employee records or national-ID-derived data until the Directorate's legal/security data owner formally approves this hosting arrangement or a migration plan moves sensitive data to an approved Iraqi/government data center. A preferred target is an Iraq-hosted PostgreSQL + object storage stack with local encrypted backups; Cloudflare may remain limited to non-sensitive static delivery/public verification only if approved.


## 13. Superseding RC Preview verification — 2026-12-31 09:46 UTC

This addendum supersedes the earlier Preview-specific statements in Sections 2, 9, 10, and 12 where those statements say the RC was not deployed, the Preview runtime could not be reached, migration 0014 was not applied to Preview, or Preview isolation was not yet confirmed. Production observations and Production safety restrictions remain unchanged.

### Verified Cloudflare Preview identity and resource isolation

Cloudflare Workers Preview API confirms:
- Preview name: `release/rc-candidate-2026-12-31`
- Preview ID: `a78ce5c161124faaa56ef43affd563ed`
- Preview deployment ID: `116ada9f-6794-426d-aec3-db4c7cd44c9b`
- Preview URL: `https://release-rc-candidate-2026-12-31-babylon-health-id.fetphash.workers.dev`
- Deployment tag: `2df06ee`
- D1 binding: `babylon-health-id-preview-v1`, ID `6cbec402-c018-4c2a-992c-e16942cf7a94`
- KV binding: ID `0abe74f1ebeb48cc8dc5b6734891a381`

The Preview's D1 and KV bindings are distinct from Production. Required secret binding names were visible, but secret values were not read.

### Runtime smoke checks

The deployed Preview returned:
- `/api/health`: HTTP 200; status `ok`, database connected, schema ready, private storage ready.
- `/api/setup/status`: HTTP 200; bootstrap available/configured, schema ready, identity verification configured, private storage configured.
- `/manifest.webmanifest`: HTTP 200; valid Arabic RTL PWA manifest with standalone display metadata.

A browser-rendering rate limit prevented reliable homepage DOM capture. The successful API and manifest checks do not certify the full interactive user journey.

### Preview migration 0014 applied and verified

Before the update, the isolated Preview D1 ledger contained migrations 0001–0013. The two badge-expiry triggers used UTC `date('now')`.

The exact SQL from `migrations/0014_baghdad_badge_expiry_triggers.sql` was applied only to Preview D1, and its migration-ledger entry was recorded. Read-only verification confirmed:
- `trg_badge_request_no_existing_active_badge` now compares against `date('now','+3 hours')`.
- `trg_badge_approval_no_duplicate_active_badge` now compares against `date('now','+3 hours')`.
- `0014_baghdad_badge_expiry_triggers.sql` exists in `d1_migrations` with applied timestamp `2026-12-31 09:45:06`.

No employee, badge, import, or push-subscription test records were inserted. No Production resources or data were changed.

### Hosting decision update

The project owner explicitly confirmed that hosting location is not a project release blocker. The earlier Iraq data-residency analysis remains a factual infrastructure observation, but it is no longer a project-level blocker under the owner's current decision. This is not a claim that the employing Directorate or any regulator has granted formal legal/security approval.

### Remaining acceptance gaps

- Full browser E2E for employee, HR, and system-admin workflows, including cross-scope denial.
- Camera permission and OCR accuracy on physical devices.
- 54×86 mm PVC and office-printer calibration, duplex alignment, and printed QR scanning.
- Real-device FCM delivery and revocation.
- Encrypted backup/restore drill with measured RPO/RTO.
- Administrator MFA and versioned push-token encryption-key rotation before Production use.

See `docs/RC-RUNTIME-VALIDATION-2026-12-31.md` for the focused runtime evidence.
