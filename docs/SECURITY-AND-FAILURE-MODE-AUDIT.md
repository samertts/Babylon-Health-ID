# تدقيق المخاطر ومسارات الفشل — Babylon Health ID

تاريخ التدقيق: 2026-12-30

## نطاق الفحص
- Cloudflare Worker routes and authorization checks.
- D1 mutations, audit events, schema constraints and request state transitions.
- KV private-file upload, replacement and cleanup paths.
- Admin console organizational hierarchy and HR account controls.
- PWA service-worker cache behavior.
- Printing page security policy compatibility.
- GitHub Actions syntax, schema and security validation.

## Defects addressed in the hardening branch

| Finding | Root cause | Corrective control |
|---|---|---|
| State change could succeed without audit record | Mutation and audit were separate D1 calls | Use a single D1 batch for employee changes, org-unit creation, badge review, design approval and HR reactivation |
| Database outage could appear as duplicate employee | Broad catch converted all errors to HTTP 409 | Only unique/constraint failures map to 409; other errors reach the safe service-unavailable handler |
| Orphaned logo/design objects | KV upload completed before D1 persistence without compensation | Delete newly uploaded objects when D1 batch fails; remove previous logo after successful replacement |
| Duplicate active badge requests | Each successful verification token could create a request without checking existing requests | Conditional INSERT excludes pending/approved requests; token is consumed only when a request is created |
| Inactive employee could be approved or printed | State transitions checked request status but not employee status | Approval, card generation and print transition require active employee |
| Repeated print confirmation produced repeated audit events | Print endpoint audited every successful/repeated call | Conditional transition and one-time audit insert |
| Shared failed-IP throttling could be reset by a successful user | Success cleanup deleted both shared-IP and account-specific counters | Clear only the matching IP/account or IP/identity bucket; retain shared IP abuse counter |
| Print actions conflicted with CSP | Generated print HTML used inline event handlers and inline script | External same-origin public/print.js; syntax check and regression contract |
| Admin UI could select incompatible organizational parents | Parent selector exposed all unit kinds | Filter allowed parent kinds, require parent where appropriate and display hierarchy |
| Browser could retain stale admin logic indefinitely | Cache-first app.js under a fixed cache key | Version shell cache and use network-first for app.js with offline fallback |
| Disabled HR account could not be reactivated | UI/API implemented disable only | Add authorized reactivation endpoint and audited UI action |

## Residual risks — not declared solved

1. Live Cloudflare configuration: GitHub CI cannot prove Production D1/KV bindings, encrypted secrets, applied migrations or live health endpoints. Preview and Production must be checked separately.
2. Backups and restoration: A backup/export and restore drill has not been completed. Do not load real employee data until recovery is demonstrated.
3. KV storage: KV is suitable only for the limited pilot asset workload. Its consistency and write quotas do not make it an institutional image archive. Evaluate private R2 or another approved durable store, with backup and retention controls, before scaling.
4. External CDN dependencies: Tesseract.js and SheetJS are loaded from jsDelivr. A CDN outage or supply-chain compromise can affect OCR/import. Pinning versions is not equivalent to integrity verification. A controlled self-hosted or integrity-pinned asset strategy remains necessary.
5. Import workflow: Current Excel import sends employee rows individually and can partially succeed. Operators must reconcile the success/failure counts and must not assume all-or-nothing behavior. A validated preview and atomic batch import endpoint is a future required improvement before large-scale onboarding.
6. Identity assurance: Browser OCR only extracts text; it does not authenticate a national ID document or prove the camera holder is the employee. Formal identity verification and institutional approval remain necessary.
7. Audit immutability: Audit events are append-only by application convention, not cryptographically chained or protected by a separate immutable archive. This is not yet a tamper-evident national audit system.
8. Print validation: CSS dimensions specify 54×86 mm, but actual PVC printer calibration, duplex alignment, browser print scaling and physical output have not been tested.
9. Privacy/legal governance: Retention periods, employee access rights, data-controller responsibilities, formal directorate approval and incident procedures require institutional review.

## Release gates

A release must not be described as production-ready until all are true:
- Worker validation and security scans pass on the exact merge commit.
- Preview D1 migrations, bindings and secrets are independently verified.
- Preview health and setup status report ready.
- Authentication, authorization, account disable/reactivation, request state transitions and file cleanup are tested with synthetic records.
- Backup and restore are demonstrated.
- Browser/PWA checks pass on supported desktop and mobile browsers.
- PVC and office printer output is physically verified.
- Institutional privacy/security approval is documented.

No production database, employee record or secret was changed during this code audit.