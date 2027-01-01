# Cloudflare Preview deployment

The Preview Worker is isolated from Production and must remain so.

## Expected resources

- Worker: `babylon-health-id-preview`
- D1: `babylon-health-id-preview-v1` — `6cbec402-c018-4c2a-992c-e16942cf7a94`
- KV: `babylon-health-files-preview-v1` — `0abe74f1ebeb48cc8dc5b6734891a381`
- Configuration: `wrangler.toml`, environment `preview`
- Public Preview URL: `https://babylon-health-id-preview.fetphash.workers.dev`

## GitHub Actions credentials

The GitHub Environment is `babylon-health-id-preview`. It uses two least-privilege Cloudflare API tokens:

1. `CLOUDFLARE_API_TOKEN`: Cloudflare **Workers Editor** permission, scoped to the Babylon Health ID Cloudflare account. Used only to deploy the Preview Worker.
2. `CLOUDFLARE_D1_API_TOKEN`: Account **D1: Edit** permission, scoped to the same account. Used only to apply Preview D1 migrations.

Never paste either token into source files, logs, pull-request comments, or this conversation. Do not grant Zone DNS or Production-resource permissions. The workflow checks both secrets before running.

## Deployment sequence

The gated workflow:
1. Runs JavaScript and OCR contract checks.
2. Replays all D1 migrations against an empty in-memory SQLite database.
3. Runs the full Python regression suite and 57k employee scale gate.
4. Runs CodeQL and Gitleaks.
5. Applies pending migrations to the isolated Preview D1 only, using `CLOUDFLARE_D1_API_TOKEN`.
6. Deploys `wrangler deploy --env preview`, using `CLOUDFLARE_API_TOKEN`.
7. Runs read-only `/api/health` and `/api/setup/status` smoke tests.

It does not deploy Production, change Production D1/KV, or create paid resources.

## Current Preview acceptance state

The Preview D1 was inspected read-only. It has no users, employees, organizational units, badge designs, badge requests, or sessions. It contains one setting for live national-ID capture. No official sector logo is configured.

Preview Worker secrets currently include `BOOTSTRAP_SECRET`, `NATIONAL_ID_PEPPER`, and `PUSH_TOKEN_ENCRYPTION_KEY`. The Preview environment still lacks `ADMIN_MFA_ENCRYPTION_KEY`, `FCM_SERVICE_ACCOUNT_JSON`, and the Firebase Web configuration variables (`FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_VAPID_KEY`). Do not paste these values into chat; set them as Worker secrets/variables in the Preview environment.

The Preview D1 migration ledger was independently rechecked on 2027-01-01 after the previous daily write limit window. Migrations `0022_badge_operator_role.sql`, `0023_dynamic_role_scopes.sql`, `0024_badge_revocation.sql`, and `0025_badge_renewal_link.sql` have now been applied to the isolated Preview D1 database. Read-back confirms 25 migrations, the `badge_operator` role and its four permissions, the dynamic scope table and indexes, the revocation/renewal columns and indexes, and a clean `PRAGMA foreign_key_check`. Preview remains empty of users, employees, and badge requests.

The Preview Worker has not yet been updated to the candidate commit. The latest gated RC workflow remains pending before the deploy job because the GitHub Environment `babylon-health-id-preview` does not contain `CLOUDFLARE_D1_API_TOKEN`. The user is currently away from their computer and has explicitly deferred adding this secret. Do not retry or bypass the credential gate, and do not deploy Production. The existing `CLOUDFLARE_API_TOKEN` remains the Worker deployment token.

## Acceptance checks after deployment

1. Verify the deployed version and exact commit SHA.
2. Verify Preview Worker bindings point to the D1 and KV IDs above.
3. Verify `/api/health` and `/api/setup/status`.
4. Use authorized real test accounts from two different institutions to test read, review, print, portrait access, and no-scope denial. Do not seed fake employee data in the live Preview database.
5. Verify Firebase/FCM only after Preview Firebase configuration and service-account secrets are set.
6. Perform physical Android camera/OCR and printer acceptance tests on actual devices.

A successful Wrangler deployment is not a substitute for physical camera, OCR accuracy, FCM delivery, or printer calibration tests.
