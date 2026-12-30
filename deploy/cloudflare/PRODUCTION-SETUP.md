# Cloudflare deployment and production readiness

## Current architecture
- Cloudflare Worker serves the application API and static PWA assets from one release.
- D1 stores user accounts, employee roster, badge requests, verification tokens, and audit events.
- The existing Workers KV binding `BABYLON_HEALTH_FILES` stores private portraits and design assets for the pilot. It is not an institutional archive or transactional object store.
- GitHub Pages publishes documentation only. It does not host the operational application or API.

## Production and Preview resources
Production:
- D1 binding: `DB` -> `babylon-health-id-db`.
- KV binding: `BABYLON_HEALTH_FILES` -> production KV namespace.
- Encrypted secrets: `BOOTSTRAP_SECRET` and `NATIONAL_ID_PEPPER`.

Preview:
- D1 binding: `DB` -> `babylon-health-id-staging`.
- KV binding: `BABYLON_HEALTH_FILES` -> separate Preview KV namespace.
- Both secrets must be independently generated for Preview and must not equal Production values.

The regression test `tests/test_environment_isolation.py` checks the configured D1/KV IDs and Worker name separation.

## Database migrations

- `migrations/0001_initial.sql` creates the initial schema. Apply it only once to a new, empty database. Do not rerun it on a populated database.
- `migrations/0002_operational_indexes.sql` adds operational indexes with `IF NOT EXISTS`. Apply it to both Production and Preview databases if those indexes are absent.
- Verify the three indexes exist before bootstrap:
  - `idx_login_attempts_window`
  - `idx_audit_actor_created`
  - `idx_badge_requests_employee_status`

Run each migration only in the matching database's D1 Console. Never point Preview at Production.

## Required activation checklist

1. Confirm the latest GitHub Actions checks and security scans pass on the exact commit to deploy.
2. Confirm the latest Cloudflare Worker deployment completed successfully. Wrangler dry-run alone is not deployment.
3. Verify Production and Preview bindings point to their own D1 and KV resources.
4. Set independent encrypted `BOOTSTRAP_SECRET` and `NATIONAL_ID_PEPPER` values for each environment. Each value must be randomly generated and at least 32 characters.
5. Apply and verify the migrations in both environments.
6. Verify the live `/api/health` and `/api/setup/status` endpoints before attempting bootstrap.
7. Create the first system administrator once, only after every readiness flag is true.
8. Test login, logout, account disablement, session expiry, rate limits, bootstrap replay, upload authorization, deletion, and orphan cleanup against Preview.
9. Complete a D1 backup/export and restore drill.
10. Obtain Iraqi privacy/legal review and formal directorate approval before loading real employee data.

Detailed step-by-step Cloudflare Dashboard instructions are in [WORKER-DEPLOY.md](./WORKER-DEPLOY.md).

## Authentication and request protection
- 60 ordinary authentication/verification requests per source IP per 10-minute window.
- 10 failed login attempts per source IP and per source-IP/account pair per 10-minute window. Successful login clears only the matching failed-attempt counters.
- Employee identity failures use a separate HMAC-derived identity/source key.
- JSON bodies are limited to 64 KiB by streamed byte counting. Multipart uploads are streamed and capped at endpoint-specific limits; Content-Length alone is not trusted.
- Password verification performs a dummy PBKDF2 operation for unknown usernames to reduce account enumeration timing differences.
- Account disablement revokes active sessions and records the audit event in one D1 batch.
- Daily scheduled cleanup removes expired sessions, used/expired verification tokens, and old rate-limit rows.

These are application-level controls, not a substitute for Cloudflare edge protection, periodic security review, or monitoring.

## Storage and privacy
KV is eventually consistent and has a comparatively low daily write quota. Do not treat it as the final store for identity photographs. For an approved production rollout, evaluate a private R2 bucket with lifecycle rules and an explicit backup/export process. R2 usage beyond its free allowance may incur charges; configure budget/usage alerts before enabling it. Never enable public bucket access.

The PWA caches only public application shell assets. It deliberately excludes `/api/` and employee information. Offline mode therefore does not provide offline transactions, identity verification, or OCR.

## Cost and free-tier position
- GitHub Actions: syntax, migration, unit/contract checks, Wrangler dry-runs, and security scanning.
- Cloudflare Workers/D1/KV free allowances may support a limited pilot, subject to current quotas and fair-use limits.
- GitHub Pages is for public documentation only.
- R2 and other paid usage must not be enabled without reviewing current pricing and obtaining approval.

## Operational safety
Do not enter real employee records until the activation checklist passes. A successful CI run or a successful deployment build does not prove the live D1/KV bindings, secrets, backups, or application workflows are correct.
