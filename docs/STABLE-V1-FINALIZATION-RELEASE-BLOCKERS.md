# Stable v1.0 Finalization — Evidence and Release Blockers
# إغلاق الإصدار Stable v1.0 — الأدلة وموانع الإطلاق

**Review date:** 2027-01-02  
**Repository:** samertts/Babylon-Health-ID  
**Working branch:** finalization/stable-v1-release-hardening-2027-01-01  
**Base:** fix/sector-branding-release-2027-01-01 at ce1377dfe452e721d4ef0f6d5321c4ff3249f6ed

## Executive decision

Stable Production Ready is **not approved**. The current Worker validation workflow for this documentation PR passed, but CI success and Wrangler dry-runs do not establish production readiness.

No Production Worker, Production D1, Production KV, or employee data was modified in this finalization pass.

## Confirmed evidence

1. The release candidate contains migration source files only through `0014_baghdad_badge_expiry_triggers.sql`.
2. Read-only Cloudflare evidence recorded in PR #110 shows the isolated Preview D1 migration ledger contains 25 entries through `0025_badge_renewal_link.sql`. The 0015–0025 sources have now been recovered from historical branches and restored on this isolated finalization branch using their exact Git blob content; replay validation is pending.
3. Production has 16 migration ledger entries, including a legacy `0004_badge_number_and_print_requirements.sql` entry absent from the current migration directory. Production migration history must not be replayed or reconstructed by guessing.
4. The Preview candidate was reported as having zero users, employees, badge requests, organizational units, audit logs, and import batches at the time of PR #110's read-only inspection.
5. Current README states sensitive API operations do not work offline; only the public PWA shell is cached. No offline queue/sync for sensitive requests is implemented.
6. Firebase Analytics and FCM exist in the RC source, but real-device push delivery and end-to-end browser validation remain unproven.
7. The technical audit identifies unresolved administrator MFA acceptance, independent backup/restore drill, FCM transactional outbox, encryption key rotation acceptance, KV storage scaling, D1 capacity/load testing, scoped HR Preview acceptance, and legacy employee-history reconciliation.
8. Physical 54×86 mm badge print acceptance, camera/OCR testing on authorized real devices, and formal institutional/legal approval remain external acceptance gates.
9. Worker validation run for PR #111: `53152348917`, conclusion `success`; validation job and both Wrangler dry-runs passed. This is CI validation only, not a live end-to-end or production deployment result.

## Migration recovery investigation

An additional read-only repository-branch search found the following exact migration files in the historical branch `feature/identity-quality-nfc-print-sizes-2027` (commit `f07be5833f2d1d4c72a36fc224376acd2db79ae0`), also corroborated for 0015–0020 by `feat/tenant-isolation-foundation-2027-01-01` (commit `6dde64c93d6ba37e36a234295b5273a5ce66e5b5`):

| File | Git blob SHA |
|---|---|
| 0015_push_token_key_version.sql | `ad248ad9adb0de06c475f4651bda6394aacc2b8a` |
| 0016_admin_totp_mfa.sql | `73148806f2a601b140d5c172e8553e6712c8e359` |
| 0017_dynamic_rbac_registry_review.sql | `1fad33b04206c0c06c6af9edde8c3069619d9bae` |
| 0018_employee_identity_change_requests.sql | `de597dee0ae41ab4ae4a12fa4b67a85364f47e90` |
| 0019_employee_notifications.sql | `11add2da087bd8ecdb574e2db8a32da5e449472b` |
| 0020_identity_capture_and_photo_review.sql | `d09e24f15a07a1694c910a17fc0e2d3c19109469` |
| 0022_badge_operator_role.sql | `4b6a01378f97df05e732761e7e9fcdfad338df4b` |
| 0023_dynamic_role_scopes.sql | `877adfe1714e3c14f4b53198cd6d9082b6ba3ab9` |
| 0024_badge_revocation.sql | `699c196e814fc42167644115acb2964e65baebc2` |
| 0025_badge_renewal_link.sql | `b0c7eaee208e1cb1e2a413e96c84b085c7ee556e` |

**Migration 0021 has now been recovered** from `feat/badge-operator-role-mainline-2026-12-31` (commit `2c0013f5623b41dfa11ebedd4d78f7af52291d5a`), exact blob `15fcdb013c35fa26e4d6ed1006f522adc5da5e84`. All eleven missing files have been restored to the isolated finalization branch with their authoritative contents. This closes the source-file recovery gap, but does not yet prove clean replay, equivalence with Preview, or safe applicability to Production.

## Mandatory blockers before Stable v1.0

### B0 — Migration source-of-truth reconciliation (release blocking)
- Verify all restored 0015–0025 files against their authoritative blob hashes, then replay the full ordered chain from a clean database and compare schema effects with Preview.
- Review the full ordered migration chain and compare its effects with Preview schema and ledger.
- Never synthesize missing migration SQL or apply guessed SQL to any live database.
- Reconcile Production's legacy migration ledger separately; do not replay existing migrations.

### B1 — Tenant isolation and delegated HR
- Exercise employee, import, organizational, badge, file, and reporting endpoints using synthetic accounts in two distinct organizational scopes.
- Assert direct API cross-scope reads and writes are denied and create no mutation.
- Keep import approval restricted until scoped behavior is proven.

### B2 — Live Preview end-to-end
- Deploy only after B0 is resolved and the full migration chain passes on a clean isolated candidate.
- Verify health/setup, login, employee creation, import staging/approval, identity verification, badge request, approval, print-state transition, public status, and audit rows.
- Use synthetic records only and clean them up with verified post-test counts.

### B3 — Security and recovery
- Verify administrator MFA implementation and recovery path.
- Verify versioned FCM token encryption and a tested key rotation path.
- Move push dispatch off synchronous request paths using an idempotent outbox/retry mechanism.
- Perform encrypted D1 and private-file backup plus restore drill in isolated resources.
- Complete CSRF, XSS, upload validation, rate-limit, authorization, and secret-scanning evidence.

### B4 — Privacy, data residency, and storage
- Obtain written institutional/security approval for data location. Cloudflare D1 region observations do not establish Iraqi data residency.
- Decide and document private image storage lifecycle and scale; KV is eventually consistent and has constrained free-tier capacity.
- Define retention, deletion, access logging, and incident response for employee portraits and national-ID-derived data.

### B5 — Operational acceptance
- Test camera/OCR on representative authorized Iraqi ID samples without retaining card images.
- Test badge printing on actual PVC and desktop printers; measure 54×86 mm at 100% scale.
- Test Android low-memory devices and weak/intermittent networks.
- Validate FCM on real devices and Analytics consent/withdrawal behavior in deployed Preview.
- Obtain required institutional acceptance before onboarding real staff.

## Work completed in this pass

- Created an isolated finalization branch based on the current sector-branding fix PR head.
- Re-checked Worker validation run `53152348917`: all validation steps and both Wrangler dry-runs passed.
- Searched historical repository branches and recovered authoritative blob identifiers for ten of the eleven missing migration files.
- Recovered and restored all eleven authoritative migrations 0015–0025, including 0021 from a separate historical branch; no guessed migration was created.
- The new migration files have not yet been applied to Preview or Production; clean replay and compatibility tests remain mandatory.
- Implemented dynamic role administration on the isolated branch: current role visibility, system-admin-only assignment, exact HR and badge-operator permission sets, audit logging, and protection against delegated `users.manage`.
- Wired the dedicated `badge_operator` profile to effective permission checks and separately scoped badge read, review, print, condition, and photo operations. Scope writes re-check the active profile and grants inside the D1 batch.
- Hardened employee update, activation, and unit-move statements against stale organizational authorization; audit/history writes are conditional on the corresponding mutation succeeding.
- Added SQLite-backed synthetic tests for cross-unit employee/request visibility, badge-role profile gating, role-aware permission listings, scope-write race conditions, and scoped badge endpoints. These do not replace live Preview route-level acceptance.
- Corrected the generated badge print template to show the approved sector identity without references to the Ministry of Health or Babylon Health Directorate.
- The latest CI runs exposed test-contract mismatches while the new controls were being added. Fixes have been committed; a successful validation result for the exact current head is still required.
- Preserved the Production safety boundary: no deploy, migration, data write, secret change, or resource mutation.

## Release rule

A Stable v1.0 tag may be created only when B0–B5 have objective evidence and the full release/security workflows pass on the exact candidate commit. Do not convert documentation or dry-run success into a production-readiness claim.
