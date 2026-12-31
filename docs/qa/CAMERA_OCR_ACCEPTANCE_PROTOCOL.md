# Camera and National ID OCR Acceptance Protocol

## Purpose

Validate camera reliability, local OCR behavior, privacy boundaries, and usability before enabling the feature for production users.

## Data handling rules

- Never commit, upload to GitHub, or attach real national ID images, screenshots, OCR text, names, or national ID numbers to test reports.
- Use clearly marked synthetic test cards for functional tests.
- If real-card accuracy evaluation is formally authorized, process cards only on approved devices, with documented consent and an approved retention/deletion procedure. Record aggregate pass/fail metrics only. Do not retain images, OCR text, or identifiers.
- Do not use OCR output as proof of identity or card authenticity. Human review and the existing employee-registry verification flow remain mandatory.
- Confirm browser storage contains only allowlisted OCR runtime/language assets. Confirm card images and API responses are not cached.

## Test matrix

| Environment | Required checks |
|---|---|
| Android Chrome, low-memory device | Rear camera permission, camera startup, sustained scan, thermal/battery behavior, close/reopen |
| Android Chrome, mid-range device | Focus, glare, low light, rotated card, OCR responsiveness |
| Desktop Chrome with webcam | Permission flow, fallback constraints, capture and manual OCR |
| Firefox / Edge where supported | Camera fallback, OCR script loading, clear unsupported-browser errors |
| Offline after first successful model download | Cached runtime and language data load; no card image/network upload |
| Offline on first use | Clear explanation that OCR assets must be downloaded before OCR can run |

## Functional scenarios

1. Grant camera permission and confirm the rear camera is selected on Android.
2. Deny permission and confirm an actionable Arabic error appears.
3. Test no camera, camera already in use, insecure HTTP, and camera switching.
4. Place a synthetic card inside the visible guide; confirm crop matches the guide boundaries.
5. Test glare, shadows, blur, rotation, partial occlusion, and different distances.
6. Confirm Arabic and Persian/Arabic-Indic digits are normalized consistently.
7. Confirm name autofill occurs only when an explicit name label is detected.
8. Confirm parent-name, address, and governorate lines are not used as employee name.
9. Confirm multiple number candidates do not auto-fill the national ID field.
10. Confirm a candidate must appear in two consecutive live reads before it is suggested.
11. Confirm existing user-entered name and ID values are never overwritten.
12. Confirm capture stops the camera and live OCR before manual OCR begins.
13. Confirm navigating away or hiding the tab stops camera tracks.
14. Confirm OCR errors do not block manual entry or the existing verification flow.

## Measurable release gates

- Automated CI: all syntax, OCR contract, D1/schema, and Wrangler production/preview dry-run checks pass.
- Camera lifecycle: 20 consecutive start/stop cycles per supported device with no stuck camera indicator, uncaught exception, or leaked active media track.
- Field extraction: evaluate at least 50 authorized, representative samples in a controlled test. Report exact-match rates separately for national ID number and employee name; do not pool the fields.
- Proposed minimum accuracy gate: at least 95% exact-match for the national ID number and 90% exact-match for the employee name. If the sample size or authorization is insufficient, mark accuracy as NOT VALIDATED rather than passing.
- False suggestion gate: zero automatic overwrites of manually entered values and zero name suggestions from address, parent-name, or unrelated fields in the test set.
- Privacy gate: network inspection confirms no card image or OCR text is sent to application endpoints; browser cache inspection confirms no card image or API response is stored.
- Performance gate: record time-to-first-OCR and steady-state scan interval on low- and mid-range devices. No production claim should be made until measured on actual devices.

## Evidence template

Record only:
- Test ID (non-identifying)
- Device model and OS/browser version
- Lighting/quality condition category
- Camera start/stop result
- Number exact-match: pass/fail
- Name exact-match: pass/fail
- Manual-value preservation: pass/fail
- Privacy/network/cache check: pass/fail
- Timing and observed performance
- Defect reference

Never include the card image, OCR transcript, name, national ID number, or other identifying details in the evidence.


## Badge print and physical-card acceptance

- The print layout uses the portrait orientation of ISO/IEC 7810 ID-1 / CR80: 53.98 mm wide × 85.60 mm high. User-facing labels may describe this as approximately 54 × 86 mm; do not use 54 × 86 mm as the exact print geometry.
- Preview both sides before printing and confirm the preview and print output use the same dimensions.
- In the browser print dialog, disable "Fit to page" / automatic scaling and select 100% or actual size where the driver supports it. Disable browser headers and footers. Select the CR80 card stock and correct duplex flip edge in the card-printer driver.
- For PVC card printers, test front/back registration, card feed orientation, safe area, punch-hole clearance, edge clipping, background rendering, portrait crop, and QR scan reliability.
- For ordinary A4/A3 desktop printers, do not assume a CR80-sized browser page will be accepted or positioned correctly. Treat this as a separate print workflow requiring a paper-sheet layout, measured crop marks, and duplex alignment testing before claiming support.
- Print a calibration sample first and measure the printed card outline with a ruler or caliper. Record width and height error in millimetres, plus front/back registration offset. Do not approve production printing if the output is clipped or scaled unpredictably.
- Scan the printed QR code using at least two independent phone camera apps. Confirm it resolves to the public badge-status endpoint and reveals only the intended badge validity state, not employee personal data.
- Test missing logo, missing portrait, missing front/back design, unavailable QR script, and slow image loading. The print action must remain blocked if required assets or QR generation are incomplete.
- Verify the "mark as printed" action is only used after the physical print has actually completed; opening the preview or opening the browser print dialog must not by itself mark a badge as printed.

## Release decision

Production release requires:
1. CI green on the exact PR head commit.
2. CodeQL and secret scanning completed without unresolved findings.
3. Physical device matrix completed.
4. Accuracy and privacy gates passed.
5. Review and approval of the pull request.

Until all gates are met, keep the change in the feature branch and do not deploy to production.
