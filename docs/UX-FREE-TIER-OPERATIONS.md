# Free-tier and UX operating standard

## Purpose
Keep the badge workflow reliable and low-cost without introducing external dependencies solely because a free tier exists. The Worker/D1 application remains the system of record for identity, employee, request, badge and audit data.

## Current architecture decisions

| Capability | Current choice | Operating rule |
|---|---|---|
| API and static UI | Cloudflare Workers + static assets | Keep API and assets same-origin; avoid third-party runtime scripts where practical. |
| Transactional records | Cloudflare D1 | One authoritative database for employee, request, badge, permissions and audit records. Do not mirror these into Firebase or analytics. |
| Private images/designs | Private KV binding currently configured | Treat KV as object storage with eventual consistency, not a transactional archive. Review retention, quotas and recovery before production use. |
| PWA shell | Browser Cache Storage | Cache only public shell assets; never cache API responses, employee records, ID images, personal photos or authenticated pages. |
| Source and CI | GitHub + Actions | Keep automated syntax, migration, schema, CodeQL and secret scanning. Track Actions minutes and artifact retention. |
| AI assistant | Optional Workers AI binding | Advisory only; core badge workflows must work when AI is unavailable. Do not send national IDs, photos, phone numbers or employee records. |
| Analytics | Not enabled by default | Do not add PostHog or other analytics until privacy approval, event minimization and data residency review. Prefer aggregate, non-identifying operational counters. |
| Firebase/FCM | Optional push only | Do not use Firebase as a second employee/identity database. Push must remain optional and never be required for login or badge issuance. |

## Free-tier evaluation gate

Before enabling any service, record: current plan name, included quota, CPU/request/storage limits, overage behavior, regional availability, data processing locations, retention/deletion terms, export capability, vendor lock-in, and fallback. Recheck official vendor terms before release because quotas and free plans change. A feature is not considered free if its core production use requires an unapproved paid upgrade.

Do not add R2, paid email/SMS, paid OCR, or paid analytics without an explicit budget decision. Do not assume a service is available in Iraq or that data is hosted in Iraq. Cloudflare service availability and data location must be assessed against Iraqi public-sector requirements before real personal data is used.

## UX requirements

- Arabic is the default language and RTL is mandatory; any English content must retain correct LTR rendering.
- Every page must have a clear primary action, visible page title, consistent navigation and useful empty/loading/error/success states.
- Keyboard users must be able to skip repeated navigation, see focus, operate all controls and understand validation errors.
- Touch targets should be comfortably usable on mobile; forms should avoid horizontal scrolling and preserve entered values after recoverable errors.
- Network loss must be clearly communicated. Offline shell access does not mean API submission, authentication, approval or verification works offline.
- Never imply that an operation succeeded until the server confirms it. Never record printing or delivery as complete without user confirmation.
- Do not automatically reload an updated PWA while a user may be editing a form. Preserve drafts before applying updates.
- Avoid analytics events containing identifiers, free-text, national ID, phone, names, images, tokens or request payloads.

## Performance and cost budgets to measure

These are acceptance targets to measure on representative devices and weak networks, not claims of current performance:

- Initial compressed transfer for the public shell: target <= 300 KB excluding OCR libraries and user-selected files.
- Largest Contentful Paint: target <= 2.5 s on a representative mid-range Android device and agreed test network.
- Cumulative Layout Shift: target <= 0.1.
- Interaction to Next Paint: target <= 200 ms where measurable.
- No periodic connectivity polling; use browser online/offline events only as hints.
- Avoid loading OCR/Excel libraries until the user opens the relevant task.
- Keep imports chunked and bounded by the existing server limits; retry operations must be idempotent.

Measure with Lighthouse and browser performance tools. Record device, browser, network profile, build SHA and raw result. Do not publish a score without test evidence.

## Accessibility and usability test checklist

1. Keyboard-only navigation, skip link and visible focus.
2. Screen-reader names for form controls, buttons, status messages and dialogs.
3. 200% zoom and narrow mobile viewport without lost actions.
4. Contrast and non-color status indicators.
5. Arabic numerals, dates, phone formats and mixed RTL/LTR identifiers.
6. Form validation announced next to the relevant field; preserve entered values after a recoverable error.
7. Clear offline message and clear distinction between cached shell and server-backed actions.
8. Print preview at exact 54 x 86 mm, checked separately on each printer model.

## Release blockers

- No real employee or national ID data before legal/security approval and verified environment configuration.
- No new analytics or third-party tracking without privacy review.
- No production D1/KV changes from a Preview workflow.
- No claim of offline submission, camera compatibility, OCR accuracy or physical print correctness without device tests.
- No production launch until a clean Preview database is migrated and end-to-end smoke tests pass.

## Current implementation in this change

- Adds a keyboard skip link to the main content.
- Adds a small offline connection notice driven by browser online/offline events only; it does not queue or claim to save API operations.
- Documents service-of-record boundaries and why Firebase/PostHog should not duplicate authoritative employee data.
- Adds this standard as an explicit release reference.
