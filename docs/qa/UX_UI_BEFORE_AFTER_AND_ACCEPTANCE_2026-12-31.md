# UX/UI Review and Acceptance Targets

**Date:** 2026-12-31  
**Branch:** `improve/ux-free-tier-optimization-2026-12-31`

## Before / after review

| Area | Baseline observation | Change in this branch | Evidence / limitation |
|---|---|---|---|
| Admin navigation | Navigation existed as horizontally scrolling section links; no in-page section search or breadcrumb | Added client-side section search, Enter-to-open, live empty-result announcement, and active-section breadcrumb | `public/app.js`, `public/index.html`, `tests/test_pwa_ux_contract.cjs` |
| Mobile navigation | Admin links were horizontally scrollable; utility context was limited | Search and breadcrumb stack vertically at ≤640px | CSS contract assertion; physical viewport testing still required |
| Offline shell refresh | Cached shell returned immediately while background refresh could reject without handling | Refresh now falls back to cache on network failure | Service Worker contract test; browser offline E2E still required |
| PWA upgrade | Shell cache named v4 | Shell cache bumped to v5; separate OCR cache retained | Service Worker contract test; real old-client upgrade test still required |
| Privacy | API responses were already excluded from Cache Storage | No change to the policy; regression assertion added | Contract test only |
| Employee forms | Existing OCR, input validation and import preview remain unchanged | No workflow-breaking form changes in this pass | Existing data-quality/OCR tests; no field-count reduction claimed |

## What was intentionally not changed

- No external analytics, session replay, advertising, or tracking scripts.
- No remote OCR or AI dependency.
- No local persistence of national IDs, portraits, or unsent employee requests.
- No changes to badge size, issuance states, permissions, D1 schema, or Production bindings.
- No R2/KV migration, Firebase configuration changes, or Turnstile deployment.
- No new PDF export or unverified A4/A3 printing path.

## Performance targets (not measured results)

| Metric | Pilot target | Measurement method |
|---|---:|---|
| Public shell first load on mid-range Android over 4G | p75 ≤ 3.0 s | Lighthouse + real-device navigation timing |
| Repeat visit after shell cache | p75 ≤ 1.5 s | Lighthouse/Performance API |
| Main API read endpoint | p95 ≤ 800 ms under pilot load | Synthetic API load test |
| Core request submission | p95 ≤ 2.0 s excluding image upload | E2E + server timings |
| Layout shift | CLS ≤ 0.10 | Lighthouse / Web Vitals |
| Accessibility | WCAG 2.2 AA critical flows, Lighthouse accessibility ≥ 95 | Automated audit + keyboard/screen-reader manual test |
| JavaScript errors | Zero uncaught errors in core journeys | Browser console E2E |
| Request steps | Establish baseline per employee/HR scenario, then reduce without removing validation | Observed usability session; record task completion and error rate |

No Lighthouse, Android, p95, or usability session measurements were run in this code-only branch. Targets must not be reported as achieved.

## Required browser acceptance matrix

- Desktop Chrome: employee, HR, and system administrator journeys.
- Android Chrome small phone (360–390 CSS px): camera permission, OCR, photo capture, import-independent flows, touch targets.
- Tablet width: responsive dashboard, tables, navigation, and print preview.
- Keyboard-only: login, section search, page activation, dialogs, forms, and error recovery.
- Screen reader: labels, live status, dialog focus, navigation current state, and table/card labels.
- Network profiles: online, offline after first load, slow 3G, network loss during request, and reconnect.
- PWA upgrade: old shell open during deployment, new tab after deployment, cache cleanup, OCR cache retention.
- Print: CR80 PVC and desktop printer at 100% scale; separate A4/A3 sheet acceptance if implemented later.

## Completion rule

The changes are a targeted UX/resilience improvement, not a claim that the entire product has completed usability or performance acceptance. Mark each target as passed only after retaining test output, browser version, device model, network profile, and timestamp.
