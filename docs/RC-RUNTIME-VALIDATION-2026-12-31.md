# RC Runtime Validation — 2026-12-31

## Scope
Read-only runtime verification of the Cloudflare PR Preview for `release/rc-candidate-2026-12-31`, plus one additive migration applied only to the isolated Preview D1 database. Production Worker, Production D1, Production KV, Production secrets, and employee records were not changed.

## Preview identity and isolation
Cloudflare Workers Preview API confirms:
- Preview name: `release/rc-candidate-2026-12-31`
- Preview ID: `a78ce5c161124faaa56ef43affd563ed`
- Preview deployment ID: `116ada9f-6794-426d-aec3-db4c7cd44c9b`
- Preview URL: `https://release-rc-candidate-2026-12-31-babylon-health-id.fetphash.workers.dev`
- Deployment annotation tag: `2df06ee`
- D1 binding `DB`: `6cbec402-c018-4c2a-992c-e16942cf7a94` (`babylon-health-id-preview-v1`)
- KV binding `BABYLON_HEALTH_FILES`: `0abe74f1ebeb48cc8dc5b6734891a381`
- Required Preview secrets are bound: `BOOTSTRAP_SECRET`, `NATIONAL_ID_PEPPER`, `BADGE_QR_SECRET`. Secret values were not read.

This confirms the PR Preview is using the isolated Preview D1 and KV resources, not the Production D1/KV bindings.

## Runtime checks
All checks below were executed against the Preview deployment:
- `GET /api/health`: HTTP 200; `status=ok`, database connected, schema ready, private storage ready, mode ready.
- `GET /api/setup/status`: HTTP 200; bootstrap available/configured, database schema ready, identity verification configured, private storage configured.
- `GET /manifest.webmanifest`: HTTP 200; valid JSON manifest, Arabic Iraq locale, RTL, standalone PWA display, app name and icon reference present.

A browser-rendering rate limit prevented a reliable homepage DOM capture in this run. No claim is made that the full browser UI, camera, OCR, or print workflow passed.

## Preview migration 0014
Before migration, the Preview D1 ledger contained migrations 0001–0013. The two active-badge guard triggers used SQLite UTC `date('now')`, which could disagree with the application's Asia/Baghdad date near midnight.

Applied the exact additive SQL from `migrations/0014_baghdad_badge_expiry_triggers.sql` to Preview D1 only:
- Recreated `trg_badge_request_no_existing_active_badge`.
- Recreated `trg_badge_approval_no_duplicate_active_badge`.
- Both now compare expiry against `date('now','+3 hours')`.
- Recorded `0014_baghdad_badge_expiry_triggers.sql` in `d1_migrations`.

Post-apply read-only inspection confirmed both trigger definitions and the migration ledger entry with applied timestamp `2026-12-31 09:45:06`. D1 reported the write served by region `WEUR`, the intended Preview database region.

## Not yet verified
- Full interactive browser flows for employee onboarding, HR operations, approval, badge download, and print.
- Runtime cross-scope authorization denial using synthetic HR accounts.
- Live camera permission and OCR accuracy on physical devices.
- PVC and office printer calibration, duplex alignment, and QR scan after print.
- Real-device Firebase FCM delivery and revocation.
- Encrypted backup/restore drill with measured RPO/RTO.
- Privileged-admin MFA and push-token encryption key rotation remain security hardening items before production use.

## Safety record
- No Production resources or data were changed.
- No employee personal data was read or created.
- No test employee or badge record was inserted.
- The only database mutation was the documented 0014 trigger migration and migration-ledger entry on the isolated Preview D1.
- This is a Preview runtime validation report, not a production-readiness certification.

## ملخص عربي
تم التحقق من هوية بيئة Preview وربطها بقاعدة D1 وKV منفصلتين عن الإنتاج. نجحت واجهات الصحة والإعدادات وملف PWA. طُبق ترحيل 0014 على قاعدة Preview فقط، وتأكد وجود مشغلات تاريخ الصلاحية بتوقيت بغداد وتسجيل الترحيل. لم تُختبر بعد عمليات النظام التفاعلية أو الكاميرا وOCR والطباعة الفعلية والإشعارات على أجهزة حقيقية. لم تُمس بيانات الإنتاج أو بيانات الموظفين.
