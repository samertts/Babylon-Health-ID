# Babylon Health ID – Cloudflare Worker deployment

The operational application is served by the Cloudflare Worker configured in `wrangler.toml`. GitHub Pages is documentation only; it is not the application host.

## Source and build configuration

Cloudflare's build integration is configured to clone this source repository:
https://github.com/samertts/Babylon-Health-ID

Expected settings:
- Root directory: `/`
- Build command: leave empty
- Deploy command: `npx wrangler deploy`
- Preview command: leave empty
- Production Worker name: `babylon-health-id`
- Preview Worker name: `babylon-health-id-preview`

A GitHub Actions Wrangler **dry-run is not a deployment**. A successful GitHub check proves the configuration can be built, not that Cloudflare has deployed it or that its live bindings are correct. After a merge to `main`, confirm the corresponding Cloudflare build/deployment reports success before treating the release as live.

## Resources

Production:
- D1 binding `DB` -> `babylon-health-id-db`
- KV binding `BABYLON_HEALTH_FILES` -> production KV namespace in `wrangler.toml`

Preview:
- D1 binding `DB` -> `babylon-health-id-staging`
- KV binding `BABYLON_HEALTH_FILES` -> preview KV namespace in `wrangler.toml`

The automated test `tests/test_environment_isolation.py` guards against reusing production D1/KV identifiers in Preview.

## Required secrets

Set these as encrypted Worker secrets, separately for Production and Preview:
- `BOOTSTRAP_SECRET`: independently generated random value, at least 32 characters.
- `NATIONAL_ID_PEPPER`: a different independently generated random value, at least 32 characters.

Never use the same values between Production and Preview. Do not commit them, put them in browser code, send them in chat, or include them in screenshots. If a secret is lost, rotate it through Cloudflare and follow the application's recovery plan; do not try to reconstruct it.

## Activation steps in Cloudflare Dashboard

1. Sign in to Cloudflare and open **Workers & Pages**.
2. Open Worker `babylon-health-id`.
3. Open **Settings → Variables and Secrets**. Add the two names above as **Secret** values in the Production environment. Generate each value with a password manager or a cryptographically secure random generator. Save and redeploy.
4. Switch to the Preview environment / `babylon-health-id-preview` and set two new, different secret values there. Do not copy Production values.
5. Confirm **Settings → Bindings** has the production D1 binding `DB` and production KV binding `BABYLON_HEALTH_FILES`. Confirm Preview has only the staging D1/KV resources.
6. Open **D1 → babylon-health-id-db → Console**. If this database is already populated, do not rerun the initial migration. Check whether migration 0002 indexes exist. If missing, execute the idempotent SQL from `migrations/0002_operational_indexes.sql`.
7. Repeat step 6 for **D1 → babylon-health-id-staging**. Never run staging SQL against Production by mistake.
8. In **Workers & Pages → babylon-health-id → Deployments**, confirm the newest deployment is successful.

## Live verification

Open these URLs after deployment:
- `https://babylon-health-id.fetphash.workers.dev/api/health`
- `https://babylon-health-id.fetphash.workers.dev/api/setup/status`

The health response must report `status: "ok"`, `database: true`, `database_schema_ready: true`, and `private_storage: true`. Setup status must report all required configuration flags as true. Do not share secret values or passwords. If an endpoint returns an error or a false readiness flag, stop and inspect Cloudflare Worker logs and bindings before creating an administrator.

## First administrator

Only after both live endpoints pass:
1. Open the application root URL.
2. Use the first-administrator setup panel.
3. Enter a unique username, display name, and a strong password of at least 14 characters.
4. Enter the Production `BOOTSTRAP_SECRET` into the one-time bootstrap form. It is sent in a request header and must never be shared with anyone.
5. Submit once. Confirm the system signs in as the new system administrator.
6. The bootstrap endpoint only creates an administrator when the users table is empty. Do not repeat setup if the outcome is uncertain; inspect D1 first.

## Important limitation

The current Worker code implements application APIs and the PWA shell, but live operational readiness depends on real Cloudflare resources, secrets, migrations, deployment, and end-to-end tests. A green GitHub dry-run is not proof of a working live service. Do not enter real employee records until backup/restore, access-control, upload, authentication, and formal directorate approval gates are complete.
