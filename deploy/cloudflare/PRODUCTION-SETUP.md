# Cloudflare deployment and production readiness

## Current architecture
- Cloudflare Worker serves the application API and static application assets from one release.
- D1 stores user accounts, employee roster, badge requests, verification tokens, and audit events.
- Existing Workers KV binding `BABYLON_HEALTH_FILES` currently stores private portraits and design assets. It is a temporary pilot storage choice, not an institutional archive or transactional object store.
- GitHub Pages publishes documentation only. It does not host the operational application or API.

## Required bindings and secrets
Production Worker:
- D1 binding: `DB` -> `babylon-health-id-db`.
- KV binding: `BABYLON_HEALTH_FILES` -> existing private namespace.
- Encrypted secret: `BOOTSTRAP_SECRET` (random, >=32 bytes).
- Encrypted secret: `NATIONAL_ID_PEPPER` (independent random, >=32 bytes).

Preview must use its own D1 and KV resources and its own independent secrets. Never connect Preview to Production data.

## Database
Apply `migrations/0001_initial.sql` once to an empty D1 database. Verify the full schema before bootstrap. Do not re-run the migration blindly on a populated database.

## First administrator
Use the one-time bootstrap flow only after all readiness checks pass. The bootstrap endpoint is same-origin protected, rate limited, and permits creation only when the users table is empty. Do not put secrets or passwords in GitHub, browser source, screenshots, or chat.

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

## Free/public resources used
- GitHub Actions: syntax, migration, unit/contract checks, Wrangler dry-runs, and security scanning.
- Cloudflare Workers/D1/KV free allowances for pilot operation, subject to current quotas and fair-use limits.
- GitHub Pages for public documentation only.
- Cloudflare Turnstile can be added as a free anti-bot layer after site/secret keys are configured; it is not silently assumed to be active.

## Release gates
Do not enter real employee records until all of the following pass:
1. Production and Preview resource separation verified in Cloudflare.
2. CI checks and security scans green on the exact commit to deploy.
3. D1 backup/export and a restore drill completed.
4. Account creation, login, logout, disablement, session expiry, rate limits, and bootstrap replay tested against staging.
5. Upload, authorization, image deletion, and orphan cleanup tested.
6. Iraqi privacy/legal review and formal directorate approval completed.
