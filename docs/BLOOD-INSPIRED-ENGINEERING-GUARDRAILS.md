# Blood-Inspired Engineering Guardrails
# ضوابط هندسية مستوحاة من Blood

**Status:** Adopted as engineering guidance; no Blood compiler or runtime is introduced into production.
**Scope:** Babylon Health ID Worker, PWA, D1/KV integrations, tests, and AI-assisted changes.
**Baseline:** Release candidate branch `release/rc-candidate-2026-12-31`.

## 1. Decision / القرار

Blood is an early pre-alpha language. Its compiler, ownership checker, APIs, and cryptography are not suitable as production dependencies for this system today. We adopt selected engineering ideas—not the language:

- Explicit dependencies and effects.
- Clear ownership and lifecycle rules for data and resources.
- Deterministic tests with replaceable external services.
- Bounded structured concurrency.
- Fast feedback from targeted checks, while retaining mandatory full release gates.
- Property-based and state-transition testing for high-risk workflows.

The production stack remains JavaScript/TypeScript-compatible Cloudflare Workers, D1, KV, PWA, and GitHub Actions. Do not add `.blood` files, a Blood toolchain, or Blood cryptography/TLS to production without a separately approved architecture decision and security review.

## 2. Explicit effects and dependency boundaries / فصل الاعتماديات

Every application service that touches infrastructure must receive the required capabilities explicitly. Avoid hidden global access to `env`, D1, KV, clocks, randomness, network fetch, or logging inside domain logic.

Preferred shape:

- **Domain/core:** validation, state transitions, authorization decisions, formatting and deterministic calculations. No direct D1/KV/network/browser access.
- **Application/use-case:** orchestrates domain rules and calls explicit ports.
- **Adapters:** Cloudflare D1, KV, Web Crypto, clock, ID generation, mail/push, and external APIs.
- **HTTP boundary:** parses untrusted input, authenticates, authorizes, validates, invokes a use-case, and maps typed failures to safe HTTP responses.

For new or refactored code, make dependencies visible in function parameters (or a narrowly scoped dependency object). Do not perform a broad rewrite solely to conform to this document.

Example (illustrative JavaScript):

```js
export async function approveBadgeRequest({ repository, clock, actor, requestId }) {
  const request = await repository.getRequest(requestId);
  if (!request) return { ok: false, error: "NOT_FOUND" };
  if (!actor.permissions.includes("badge_requests.approve")) {
    return { ok: false, error: "FORBIDDEN" };
  }
  const approvedAt = clock.now();
  return repository.approveOnce({ requestId, actorId: actor.id, approvedAt });
}
```

The repository adapter must enforce atomicity and uniqueness in D1; a prior read followed by an unconstrained write is not an atomic approval.

## 3. Ownership, privacy and resource lifetime / الملكية ودورة حياة الموارد

- Treat request bodies, query parameters, uploaded files, OCR output, Excel cells, QR payloads, and browser messages as untrusted.
- Validate and normalize at the boundary; domain functions receive validated values.
- Do not mutate shared objects across requests or retain request-specific values in module-level mutable state.
- Keep national ID values out of logs, analytics, URLs, exception messages, and client caches. Use the existing keyed/HMAC design for matching; never substitute a plain hash.
- Do not place employee images or API responses in public Cache Storage.
- Release browser resources deterministically: stop camera tracks, terminate workers when no longer needed, revoke object URLs, and remove event listeners on teardown.
- Apply file size, MIME/content, dimensions, and rate limits before expensive image/OCR work.
- Never log secrets, session tokens, raw FCM tokens, national IDs, or personal image URLs.

## 4. Deterministic tests and replaceable effects / اختبارات حتمية

High-risk use-cases must be testable without live Cloudflare resources, real employee data, SMS, or Firebase:

- Inject a fake clock for expiry and time-window rules.
- Inject deterministic ID/random providers where uniqueness or retry behavior is tested.
- Use in-memory/fake repositories for domain and application tests.
- Keep D1 adapter tests against SQLite-compatible schema/migrations, and keep separate Preview integration tests for Cloudflare-specific behavior.
- Test failure paths: D1 unavailable, KV unavailable, duplicate writes, expired session, malformed input, timeouts, partial upload, and retry.
- Use synthetic fixtures only. Never copy production employee records into CI.

For security-sensitive operations, assert both the positive path and the denial path. Test authorization at the API/service boundary, not only by hiding UI controls.

## 5. State-machine and property tests / اختبار انتقالات الحالات

Model badge lifecycle transitions explicitly. At minimum, test that:

- A pending request cannot be printed or publicly verified as an active badge.
- Approval is idempotent or rejected safely on replay; it never creates two active badge numbers.
- Rejected requests require a reason and cannot be printed.
- Damaged/lost/replaced/expired badges cannot pass public active-status verification.
- A replacement links to exactly one prior badge and cannot be duplicated.
- HR permissions cannot approve, print, change badge status, or administer users unless those permissions were explicitly granted.
- Cross-organization access is denied even when an identifier is guessed or supplied directly.

Use table-driven and property-style tests to generate malformed phones, IDs, dates, file metadata, and state-transition sequences. Keep generators deterministic and bounded in CI. Do not add a property-testing dependency unless its maintenance and bundle/CI cost are justified.

## 6. Structured concurrency and bounded work / التزامن المنضبط

- Do not launch unawaited promises for security, audit, database, or user-visible operations.
- Await all required work before returning a success response.
- Use `Promise.all` only for independent operations; bound concurrency for batch imports and image processing.
- Apply explicit timeouts/abort signals to external network operations where supported.
- Make retries idempotent and limited; never retry a non-idempotent D1 mutation without an idempotency key or database constraint.
- A failed audit write must not be silently represented as a successful privileged operation. Define the required audit consistency for each critical action.
- Keep Excel import batches bounded (current product limit: 1,000 rows per batch and no more than 10 rows per request unless changed by a separately tested decision).

## 7. Incremental feedback without weakening release gates / فحوص سريعة دون إضعاف بوابات الإصدار

For local/PR feedback, run the narrowest relevant checks first (syntax, focused unit/contract tests, migration checks). Then run the complete mandatory suite before merge/release.

- CI caches may accelerate dependency installation, but must not cache mutable test databases or stale security results.
- Never skip authorization, tenant-isolation, migration, secret-scanning, or security tests because a file was not changed according to a heuristic.
- Pin tool versions used in release workflows.
- Keep Preview and Production bindings separate.
- A successful dry-run is not proof of a live deployment or successful D1/KV binding.
- Do not deploy Production or mutate Production D1 as part of this adoption.

## 8. Measurable acceptance criteria / معايير قبول قابلة للقياس

This document is adopted only as guidance until the following are demonstrated by CI or recorded Preview evidence:

| Area | Acceptance criterion |
|---|---|
| Determinism | Critical domain/use-case tests run without live Cloudflare, Firebase, SMS, or personal data. |
| Authorization | Every privileged API has allow and deny tests, including direct API calls. |
| Tenant isolation | Cross-tenant read/write attempts are denied in automated tests. |
| Badge lifecycle | State-transition tests prove no duplicate active badge or invalid print/verify path. |
| Concurrency | Batch work has a documented upper bound; no unawaited critical promises. |
| Privacy | CI scans and tests find no raw national IDs, session tokens, or employee images in logs/caches. |
| Reliability | D1/KV failure and retry tests produce safe, explicit outcomes without duplicate mutations. |
| Release safety | Full CI, clean Preview migration, E2E, backup/restore drill, and physical print checks remain mandatory. |

Do not claim a 99% reliability level, a performance gain, or a memory reduction without repeatable measurements and a defined test environment.

## 9. Rollout sequence / ترتيب التطبيق

1. Keep this change isolated on its own engineering branch.
2. Review existing code and tests before selecting a small, high-risk use-case (badge approval/replacement or tenant-scoped employee lookup).
3. Add deterministic tests first; refactor only the selected use-case to expose dependencies.
4. Run the complete existing CI and compare behavior before/after.
5. Validate on isolated Preview with synthetic accounts and data.
6. Merge only through review; do not alter Production resources during this work.

## References

- Blood project and its pre-alpha/cryptography warnings: https://github.com/anomalyco/blood
- Blood agent skill and workflow guidance: https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md
- Babylon Health ID release and test gates: `docs/TESTING-AND-RELEASE-CHECKLIST.md` and `docs/PHASE2-RELEASE-GATE.md`
