# Production Security and Recovery Review

**Review date:** 2026-12-30  
**Worker:** `babylon-health-id`  
**Scope:** Read-only inspection of Production D1/KV metadata and schema, deployed Worker settings, repository source, and CI results. The only Production configuration changes made during this review were removal of an orphaned Cron Trigger and enabling privacy-restricted sampled Worker logs. No Production employee, badge, or organizational records were created, edited, or deleted.

## Executive status

The application has a functioning production resource layout and a clean isolated Preview D1 candidate. This review does **not** certify production readiness for employee onboarding or badge issuance. No live end-to-end employee-to-print workflow has been completed, no physical camera/printer validation has been performed, and no independent backup export/restore drill has been demonstrated.

## Verified Production state

Read-only D1 queries returned:

| Object | Count |
|---|---:|
| Users | 1 |
| Employees | 0 |
| Organizational units | 19 |
| Badge requests | 0 |
| Badge designs | 1 |
| Audit events | 18 |
| Delegated permission rows | 0 |
| Login-attempt rate-limit rows | 15 |
| Sessions | 3 |
| Verification tokens | 0 |
| Push subscriptions | 0 |
| Push logs | 0 |
| Import batches / rows | 0 / 0 |

The single user is an active `system_admin`. No HR account exists, so delegated HR permission behavior has not been validated with a real production account.

The 19 active organizational records consist of one sector, seven divisions, and eleven centers. The current production schema exposes seven expected integrity triggers for badge issuance, employee-to-organization assignments, import staging, and organizational hierarchy.

The active badge design references two KV objects:
- `designs/babylon-default-front.svg`
- `designs/babylon-default-back.svg`

The configured official logo references `official-logo.webp`. All three referenced objects were present in the Production KV key listing at review time. The Preview KV namespace was empty, as expected for a clean candidate.

## Changes made during the review

### Preview database binding correction

The Production Wrangler configuration previously pointed Preview at `babylon-health-id-phase4-test`, while the documented clean Preview database was `babylon-health-id-preview-v1`. The latter was independently checked: migrations `0001_initial.sql` through `0011_org_hierarchy_integrity.sql` were present in its migration ledger and the expected application tables existed.

PR #64 corrected both Preview D1 binding declarations and updated two isolation tests that still asserted the old database. The initial CI failure was caused by those stale test expectations, not by a failure of the corrected resource binding.

PR #64 was merged after Worker validation and Security analysis passed on its latest head. The merge commit is `d1911eab91cd369fc07d057247830a95165e73ac`.

### Orphaned Cron Trigger

Cloudflare reported a Production Cron Trigger of `17 2 * * *`, but the deployed Worker module exports no `scheduled()` handler and the repository Wrangler configuration declares no Cron Trigger. No documented cleanup task was associated with it.

The trigger was removed and the Cloudflare API was queried again to verify the schedule list was empty. No application data was changed.

### Privacy-restricted Worker logs

Worker logs and traces were previously disabled. Logs are now enabled with:
- 5% head sampling.
- Invocation logs disabled.
- Persistence disabled.
- Query-string redaction enabled.
- Traces disabled.

This provides sampled application log visibility without enabling request invocation logs or persistent traces. It does not guarantee that arbitrary application log messages are free of sensitive values; code-level log hygiene remains required.

## Security controls observed in source

- Session cookie uses `HttpOnly`, `Secure`, and `SameSite=Strict`.
- Password verification uses PBKDF2-SHA256 with 100,000 iterations.
- Authentication failures use both IP-derived and account-derived rate-limit keys.
- Mutating API requests require an exact same-origin `Origin` header, with the bootstrap endpoint separately protected by its bootstrap secret and rate limit.
- Private file responses default to `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
- Employee portrait retrieval requires `requests.read`; badge design retrieval requires `designs.read` or `requests.print`, and print-only access cannot retrieve unapproved designs.
- Image uploads validate MIME type, file size, and file signature.
- JSON and multipart request bodies are bounded before parsing.

These are source-level observations and regression contracts, not proof that every deployed API route has passed runtime authorization tests.

## Recovery and backup status

The Production D1 database reports storage version `production` and returns a current Time Travel bookmark. Cloudflare documents Time Travel as built-in point-in-time recovery, with retention dependent on plan (7 days on Workers Free and 30 days on Workers Paid at the time of review).

A current bookmark is not proof that a restore was tested. No Production restore was attempted because it is destructive and overwrites the database in place. No separate, independently stored D1 export archive or KV backup/restore drill was verified during this review.

**Release gate:** before onboarding real employee data, define a separate encrypted backup destination, retention policy, access control, and restoration runbook. Then perform a restore drill against an isolated database and isolated file namespace. Never test restore against Production.

## Outstanding release gates

1. **Independent backups:** implement and test D1 export plus KV object backup to a separate protected destination; document retention and restore procedure.
2. **Runtime authorization:** test every route with anonymous, system-admin, HR, read-only, print-only, and revoked accounts. Include cross-organization object access checks before expanding beyond the current sector.
3. **Live HTTP smoke tests:** verify `/api/health`, `/api/setup/status`, login/logout, and representative forbidden/allowed routes against the deployed Worker.
4. **Employee lifecycle:** test staged import, duplicate detection, approval, employee movement, deactivation, audit history, badge request, review, replacement, printing, and QR status verification using synthetic data in Preview only.
5. **Physical device tests:** validate camera capture, mobile upload behavior, PVC printer output, desktop print scaling, front/back alignment, QR scan reliability, and A5/PVC print paths.
6. **Firebase:** public Firebase Web App configuration is incomplete. Push notifications remain disabled until the required public configuration is supplied and verified.
7. **Data governance:** define authorized users, organization-level data scope, retention/deletion rules, incident response, and approval ownership before real employee data is imported.

## Validation record

- PR #64 Worker validation: PASS.
- PR #64 Security analysis: PASS (CodeQL and Gitleaks).
- Post-merge Worker validation: PASS.
- Post-merge Pages deployment: PASS.
- Post-merge Security analysis: PASS (CodeQL and Gitleaks).
- Production D1 checks in this review were read-only.
- No Production restore, employee import, badge issuance, or physical-device test was performed.

## Important limitation

Automated source tests and Cloudflare configuration inspection do not establish a 99% or higher operational reliability figure. That requires measured uptime, latency, error rates, restore objectives, load tests, and field acceptance results over a defined observation period.
