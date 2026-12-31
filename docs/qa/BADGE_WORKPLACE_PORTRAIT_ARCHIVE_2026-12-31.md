# Badge workplace, portrait update, and safe archival

**Date:** 2026-12-31  
**Branch:** `improve/ux-free-tier-optimization-2026-12-31`

## CR80 print layout

- Keep exact ISO/IEC 7810 ID-1 / CR80 geometry: 53.98 × 85.60 mm in portrait orientation.
- The previous card layout reserved 10 mm for the punch area and then stacked a 10 mm logo, 23 mm portrait, 27 mm QR, labels, a long badge number, and multi-line workplace text. The front-side stack could exceed the printable content height.
- The revised layout reduces the punch-safe zone to 7.5 mm, logo to 8 mm, portrait to 18 × 19 mm, and the QR to 23.6 mm inside a 25 mm white module. Typography and spacing are compacted; long workplace and badge-number values wrap within the card.
- The exact print page dimensions are unchanged. Preview shadow/borders are screen-only; print layout remains unscaled at the CR80 page size.
- Physical print quality still requires printer-driver calibration and actual PVC card tests. CSS dimensions alone do not certify physical output.

## Workplace selection

- The employee verification response now includes active organizational units after the employee name and national ID match.
- The employee must select the actual workplace before submitting a new badge request.
- The selected unit is stored as `badge_requests.workplace_org_unit_id`, separate from the employee's HR registry assignment. This prevents a self-service badge request from silently changing the authoritative HR employee organization.
- Administrators see the selected workplace in the request list and printed badge.
- Existing badge requests without this field fall back to the employee's current registry unit.
- The selected workplace must exist and be active at request submission. Administrative review remains mandatory.

## Self-service portrait update

- Employees can choose the operation `تحديث صورة باج قائم` and repeat the existing live national-card capture/OCR and employee registry matching process.
- The update path additionally requires the phone number to match the phone number already stored in the employee registry.
- A short-lived, one-time verification token is purpose-bound (`portrait_update`) and cannot be used to create a new badge request.
- The update endpoint changes the portrait key on the latest active, unexpired, approved/printed badge. It does not change the badge number, approval status, validity date, or workplace.
- The new file is validated and stored privately. The old portrait object is removed only after the D1 update and token consumption succeed.
- Uploads are bounded and rate-limited. Verification is rate-limited by the existing employee identity protections.
- **Important limitation:** phone matching is not SMS OTP or proof of current phone possession. The UI says so explicitly. Do not describe this as phone-based two-factor authentication. If a later deployment requires possession proof, add an approved OTP provider and test delivery, replay, expiry, rate limits, and account recovery.

## Archival and deletion policy

- Employee retirement is represented by the existing inactive state, now requiring a reason. This covers transfer out of the directorate, death, retirement, resignation, or other administrative reasons. The employee record and audit history are retained; push subscriptions are disabled.
- Organizational units already support deactivation, but only after active child units and active employees have been moved or otherwise handled.
- Badge designs now support archive and reactivation. Archived designs are excluded from new badge issuance but their files remain available for historical badges and reprints.
- Replacing the official logo already deletes the previous logo object after the new logo and settings update succeed.
- An inactive employee may be permanently deleted only by the system administrator and only if there is no badge-request history and no organizational-movement history. The deletion is audited; employees with any such history must remain archived.
- An archived design may be permanently deleted only when no badge request references it. Its front/back KV objects are removed after the D1 delete succeeds. Designs used by historical badges remain archived and available for reprints.
- Badge requests and audit logs are never hard-deleted through ordinary administration. This protects legal traceability, replacement chains, and QR status history.
- Replacing the official logo deletes the previous object after the new logo pointer is committed. This is safe because badge rendering uses the current official logo rather than a per-badge historical logo snapshot.
- Any broader legally required purge workflow must be separately specified, retention-checked, authorized, and audited.

## Migration

Migration `0015_badge_workplace_and_portrait_update.sql` adds:
- `badge_requests.workplace_org_unit_id`
- `verification_tokens.purpose`
- an index for workplace/status filtering.

Existing verification tokens default to `badge_request`; existing badge rows remain readable and use the employee registry workplace as fallback.

## Validation required

- Automated migration, schema, JavaScript syntax, and regression tests.
- Two synthetic employee scenarios: initial badge request with a selected workplace; portrait update for an already printed badge with matching and mismatching phone numbers.
- Confirm the same verification token cannot be used twice or across purposes.
- Confirm archived designs remain usable for historical badge preview/reprint but cannot be selected as the active new-request design.
- Confirm employee retirement records a reason and revokes push subscriptions.
- On physical printers, print at 100% / actual size and measure the CR80 card; verify front/back alignment, safe area, photo crop, and QR scan.
- Do not apply migration 0015 to production until the existing production migration-ledger discrepancy has been reconciled and a verified backup/restore drill completed.
