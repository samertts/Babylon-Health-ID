# Stable v1.0 Finalization — Evidence and Release Blockers
# إغلاق الإصدار Stable v1.0 — الأدلة وموانع الإطلاق

**Review date:** 2027-01-01  
**Repository:** samertts/Babylon-Health-ID  
**Working branch:** finalization/stable-v1-release-hardening-2027-01-01  
**Base:** fix/sector-branding-release-2027-01-01 at ce1377dfe452e721d4ef0f6d5321c4ff3249f6ed

## Executive decision

Stable Production Ready is **not approved**. The latest code-validation workflow on the current branding-fix PR passed, but CI success and Wrangler dry-runs do not establish production readiness.

No Production Worker, Production D1, Production KV, or employee data was modified in this finalization pass.

## Confirmed evidence

1. The current release candidate contains migration source files only through `0014_baghdad_badge_expiry_triggers.sql`.
2. The open release PR #110 records read-only Cloudflare evidence that the isolated Preview D1 migration ledger contains 25 entries through `0025_badge_renewal_link.sql`, while source files `0015`–`0025` are absent from the release branch.
3. Production has 16 migration ledger entries, including a legacy `0004_badge_number_and_print_requirements.sql` entry absent from the current migration directory. Production migration history must not be replayed or reconstructed by guessing.
4. The Preview candidate was reported as having zero users, employees, badge requests, organizational units, audit logs, and import batches at the time of the read-only inspection in PR #110.
5. Current README explicitly says API operations and sensitive workflows do not work offline; only the public PWA shell is cached. No offline queue/sync for sensitive requests is implemented.
6. Firebase Analytics and FCM exist in the RC source, but real-device push delivery and end-to-end browser validation remain unproven.
7. The technical audit identifies unresolved administrator MFA, independent backup/restore drill, FCM transactional outbox, encryption key rotation, KV storage scaling, D1 capacity/load testing, scoped HR Preview acceptance, and legacy employee-history reconciliation.
8. Physical 54×86 mm badge print acceptance, camera/OCR testing on authorized real devices, and formal institutional/legal approval remain external acceptance gates.
9. Current worker-validation run for PR #110: `53150089543`, conclusion `success`. This is CI validation only, not a live end-to-end or production deployment result.

## Mandatory blockers before Stable v1.0

### B0 — Migration source-of-truth reconciliation (release blocking)
- Recover the exact, reviewed source of migrations 0015–0025 from an authoritative repository history or approved backup.
- Compare their effects with the Preview D1 schema and migration ledger.
- Never synthesize missing migration SQL from assumptions or apply guessed SQL to any live database.
- Reconcile Production's legacy migration ledger separately; do not replay existing migrations.

### B1 — Tenant isolation and delegated HR
- Exercise all employee, import, organizational, badge, file, and reporting endpoints using synthetic accounts in two distinct organizational scopes.
- Assert direct API cross-scope reads and writes return denial and create no mutation.
- Keep import approval restricted until scoped behavior is proven.

### B2 — Live Preview end-to-end
- Deploy only after B0 is resolved and the full migration chain passes on a clean isolated candidate.
- Verify health/setup, login, employee creation, import staging/approval, identity verification, badge request, approval, print-state transition, public status, and audit rows.
- Use synthetic records only and clean them up with verified post-test counts.

### B3 — Security and recovery
- Enforce administrator MFA or document an approved compensating control before real employee data.
- Add a versioned FCM token-encryption key rotation path.
- Move push dispatch off synchronous request paths using an idempotent outbox/retry mechanism.
- Perform encrypted D1 and private-file backup plus restore drill in isolated resources.
- Complete CSRF, XSS, upload validation, rate-limit, authorization, and secret-scanning evidence.

### B4 — Privacy, data residency, and storage
- Obtain written institutional/security approval for data location. Current Cloudflare D1 region observations do not establish Iraqi data residency.
- Decide and document private image storage lifecycle and scale; KV is eventually consistent and has a constrained free-tier capacity.
- Define retention, deletion, access logging, and incident response for employee portraits and national-ID-derived data.

### B5 — Operational acceptance
- Test camera/OCR on representative authorized Iraqi ID samples without retaining card images.
- Test badge printing on actual PVC and desktop printers; measure 54×86 mm at 100% scale.
- Test Android low-memory devices and weak/intermittent networks.
- Validate FCM on real devices and Analytics consent/withdrawal behavior in the deployed Preview browser.
- Obtain the required institutional acceptance before onboarding real staff.

## Work completed in this pass

- Rebased the finalization workstream on the current sector-branding fix PR head, not the older engineering branch.
- Created this isolated finalization branch from commit `ce1377dfe452e721d4ef0f6d5321c4ff3249f6ed`.
- Re-checked the latest Worker validation run for PR #110 and confirmed all CI steps completed successfully.
- Preserved the Production safety boundary: no deploy, migration, data write, secret change, or resource mutation.

## Release rule

A Stable v1.0 tag may be created only when B0–B5 have objective evidence and the full release/security workflows pass on the exact candidate commit. Do not convert documentation or dry-run success into a production-readiness claim.
