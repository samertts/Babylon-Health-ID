# Free Services and UX Optimization Plan

**Reviewed:** 2026-12-31  
**Scope:** Current repository configuration and published provider plan documentation. Limits are indicative snapshots and must be rechecked before procurement or production rollout.

## Decisions

1. Keep Cloudflare Workers + D1 + KV + Workers Static Assets as the existing application platform. Do not migrate data stores during this UX pass.
2. Keep authoritative employee, badge, permission, and audit data in D1. KV is only an object store for existing private images/design assets; it is not a transactional database.
3. Do not add paid AI, external generative AI, session replay, advertising, or third-party behavioral tracking.
4. Keep OCR in-browser with pinned Tesseract.js; do not move national-ID OCR to a remote service.
5. Use Cloudflare Web Analytics only for aggregate public-page performance if enabled after privacy review. Do not send employee IDs, badge IDs, form values, role names, or authentication state to analytics.
6. Keep Firebase only for optional FCM notifications. It is not a source of truth and is not required for issuing, reviewing, printing, or validating badges.
7. Do not enable R2, Queues, Turnstile, Workers AI, or Cron as runtime dependencies in this branch. They require environment-specific configuration and acceptance tests. This avoids adding hidden operational dependencies.

## Free-plan comparison

| Service | Published no-cost allowance / capability | Project use | Decision and risk |
|---|---|---|---|
| Workers Free | 100,000 Worker requests/day across scripts; 10 ms CPU per invocation | API execution | Keep. Batch queries, bound request sizes, and avoid CPU-heavy OCR on Worker. |
| Workers Static Assets | Static asset requests free/unlimited; 20,000 files/version and 25 MiB/file on Free | HTML/CSS/JS/icons | Keep. Static assets are preferable to routing every request through Worker code. |
| D1 Free | 5 million rows read/day, 100,000 rows written/day, 5 GB total account storage; per-database size limit applies | Authoritative relational records | Keep. Use indexes, bounded queries and pagination. Never use free quota as an availability guarantee. |
| KV Free | 100,000 reads/day, 1,000 writes/deletes/lists/day, 1 GB storage | Existing private objects/config only | Keep temporarily. Eventual consistency means it must not hold authoritative state, transactional counters, or audit truth. |
| R2 Free tier | 10 GB-month storage, 1 million Class A operations/month, 10 million Class B/month, free egress (Standard only) | Candidate for object storage | Do not migrate in this pass. R2 is not guaranteed free above allowance; verify billing setup and lifecycle/backup design first. |
| Queues Free | 10,000 operations/day; Free retention fixed at 24 hours | Optional asynchronous notifications/cleanup | Not required for core workflow. Do not put durable audit or badge issuance behind a 24-hour queue. |
| Cron Triggers | Available on Workers; execution counts against Worker quotas and product limits | Periodic cleanup/review reminders | No cron added: delegation expiry and backup verification need durable, tested state transitions before scheduling. |
| Turnstile Free | Up to 20 widgets; unlimited challenge/verification requests; 10 hostnames/widget | Bot friction on public forms | Candidate, not enabled here. Requires server-side Siteverify, hostname/action binding, replay protection, and an offline fallback. |
| Web Analytics | Free privacy-oriented RUM; no visitor personal data collected according to provider docs | Aggregate page performance | Preferred over PostHog for public performance only, but not activated by this branch. Verify domain and consent policy before adding beacon. |
| Workers AI | 10,000 Neurons/day free allocation; further use requires Paid plan | Optional helper functions | Not used. AI is not needed for issuance and must never be a dependency for core workflow. |
| GitHub Actions Free | 2,000 standard runner minutes/month for GitHub Free private repositories; public standard runners are free | CI validation | Keep existing tests lean; add no heavy browser stack until runner/time budgets are measured. |
| CodeQL | Free for public repositories; private repositories require GitHub Code Security/eligible paid plan | Static security analysis | Existing workflow can run if repository visibility/entitlement supports it. Verify repository setting; do not assume private-repo CodeQL is free. |
| Dependabot | Alerts available for user- and organization-owned repositories; security updates depend on supported ecosystem/configuration | Dependency alerts | Enable alerts and review PRs; do not auto-merge dependency updates. |
| Firebase Spark | FCM and Firebase Analytics are no-cost products; Analytics reports up to 500 distinct events | Optional push only | Keep FCM optional. Avoid Analytics for authenticated employee journeys and never send personal or employment data. |
| PostHog Free | 1M analytics events/month, 5K web session recordings/month, 1M feature-flag requests/month (published free tier) | Product analytics | Reject for employee portal. External event/replay collection is unnecessary privacy risk; free quota is not a data-governance approval. |
| Tesseract.js | Open-source browser OCR; already pinned in app | National ID text extraction | Keep local, cache only pinned runtime/language assets. OCR is not identity proof. |
| PaddleOCR / OpenCV | Open-source OCR/vision libraries; heavier runtime and model assets | Possible future high-accuracy processing | Do not add to the mobile client without representative Arabic-ID benchmarks; increases download, CPU, memory and battery. |
| QRCode library | Existing local `/vendor/qrcode.min.js` | Badge QR generation | Keep local and version-pinned. Test scan quality on physical cards. |
| PDF libraries | Several open-source options exist | PDF export | Do not add until the exact PDF output and printer calibration requirements are defined. Browser print is currently the validated code path; PDF output is not yet a validated deliverable. |

## Cost and scaling controls

- Static assets should remain served by the Workers Static Assets binding; avoid Worker-first routing for ordinary assets.
- Do not add third-party analytics scripts to authenticated pages.
- Use D1 indexes and cursor pagination before increasing free-tier quotas.
- Set Cloudflare account usage alerts and review daily D1 rows read/written, Worker invocations/CPU, KV writes and storage, and R2/Queues if later enabled.
- Cloudflare Free limits can cause requests to fail when exceeded; they are not a high-availability SLA.
- Do not store sensitive documents in browser Cache Storage, analytics payloads, error telemetry, or session recordings.
- Keep AI/FCM optional and isolate failures from badge workflows.
- Re-evaluate plan limits quarterly and before any expansion beyond a pilot sector.

## UX changes implemented in this branch

### Administrative navigation
- Added a local search field for dashboard sections.
- Search is client-side only; no data is sent to a service.
- Added a breadcrumb showing the active dashboard section.
- Search supports Enter to open the first matching section and announces empty results accessibly.
- Search and breadcrumb stack on small screens.
- Existing permission-filtered links remain the navigation source; API authorization remains authoritative.

### PWA resilience
- Fixed a Service Worker failure path where a background shell refresh could reject while a cached response was already returned. The refresh now falls back to the cached response and does not create an unhandled network rejection.
- Bumped the shell cache version to v5 so clients install the updated shell as a new cache generation. The separate OCR cache is retained.
- API responses remain excluded from Cache Storage.

## Validation added

- `tests/test_pwa_ux_contract.cjs` checks cache versioning, offline refresh fallback, API cache exclusion, OCR cache preservation, local navigation search, breadcrumb, empty-result announcement, and mobile layout.
- CI now runs this contract test with the existing Worker validation suite.
- Static contract tests do not replace browser E2E, Android Chrome testing, real offline/reconnect testing, or Lighthouse measurements.

## Not claimed as completed

- No real-device Lighthouse score or p95 page-load benchmark was collected.
- No live Turnstile widget or Siteverify secret was configured.
- No R2 migration or backup was performed.
- No Queue/Cron/Workers AI dependency was added.
- No Firebase Analytics or PostHog instrumentation was enabled.
- No PDF export or multi-badge A4/A3 sheet output was certified.
- No real employee data was used for testing.
