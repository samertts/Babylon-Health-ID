# RC Identity, Firebase and MFA Validation — 2026-12-31

## Source and CI
- Feature branch: `feature/identity-quality-nfc-print-sizes-2027`
- Current source head: `84b9c7826c5b85ab719e79ee0079e190afae1580`
- Draft PR: https://github.com/samertts/Babylon-Health-ID/pull/94
- Worker validation: PASS, run 52949440021.
- Security analysis (Gitleaks + CodeQL): PASS, run 52949440022.
- The CI run includes Python regression tests, JavaScript syntax and runtime contracts, D1 migration replay on a fresh SQLite database, Wrangler Production/Preview dry-runs, and the RFC 6238 TOTP test vector.

## Preview runtime evidence
The last verified Git-integration Preview build is Worker version 110, built from the feature branch through commit `a4aab4fa78137ea5adcc80d942a6eb42ddd7faa0`. Its preview URL is:
https://770df6c3-babylon-health-id.fetphash.workers.dev

Read-only runtime checks on that Preview:
- `GET /api/health`: HTTP 200; database connected, schema ready, private storage ready.
- `GET /api/setup/status`: HTTP 200; bootstrap, identity verification and private storage configured.
- `GET /api/public/push-config`: HTTP 200; Firebase Web App config and VAPID public key present, but `enabled=false`. The version-110 response does not distinguish whether the FCM service-account value is missing/empty or the push-token encryption key is shorter than the required 32 characters.
- The source head includes safe boolean diagnostics to distinguish Firebase service-account readiness from token-encryption readiness, but that latest diagnostics change still requires a fresh Preview build.
- Do not infer that a physical-device FCM notification was delivered from these endpoint checks.

## Preview D1 migrations
The isolated Preview D1 database `babylon-health-id-preview-v1` was updated and read back:
- `0015_push_token_key_version.sql`: adds `token_key_version`, default `legacy`.
- `0016_admin_totp_mfa.sql`: adds encrypted TOTP fields, challenge table, and one-time recovery-code table.
- The Preview users table and FCM subscription table were empty when these migrations were applied.
- Production D1, Production Worker, Production KV and Production secrets were not modified.

## Firebase
- Firebase project `babylon-health-id` and FCM HTTP v1 are configured in Firebase Console.
- The Preview push-config response exposes a complete Web App config and VAPID public key, but FCM remains disabled.
- The Worker expects `FCM_SERVICE_ACCOUNT_JSON` with `client_email`, `private_key`, and matching `project_id`, plus a push-token encryption key of at least 32 characters.
- Firebase Analytics remains consent-gated and can be withdrawn.
- A verified employee-only FCM self-test endpoint is implemented; it has not been run against a real registered phone.

## Privileged MFA and push-key rotation
- TOTP MFA is mandatory for `system_admin` and `hr_manager`.
- Unenrolled privileged accounts are restricted to MFA enrollment and logout.
- TOTP secrets are AES-GCM encrypted; 10 recovery codes are generated, stored as hashes, and consumed atomically.
- `ADMIN_MFA_ENCRYPTION_KEY` is required but not yet configured in Preview; enrollment is therefore blocked.
- FCM token encryption supports legacy and versioned keys. The rotation operation migrates up to 50 rows per call and records an audit event.
- `PUSH_TOKEN_ENCRYPTION_KEY_V2` is not yet configured. Do not start rotation until the V2 secret is stored and active version is set to `v2`.

## Identity capture, print and NFC
- Photo screening checks resolution, luminance, contrast and blur locally. FaceDetector is used only when the browser supports it; otherwise explicit visual confirmation is required. This is not facial recognition and needs pilot calibration.
- Print presets: CR80/ID-1, 54×86 mm, 60×90 mm, 70×100 mm, and custom width 45–100 mm / height 60–140 mm. Physical calibration and approval of each alternate-size design remain outstanding.
- Web NFC reads NDEF records only. It does not read protected national-card chip data or issue APDU commands. Official card protocol/access documentation and authorized test cards are required before implementing a secure Iraqi National ID chip reader.

## Not yet accepted
- Employee onboarding → HR review → approval → badge issue/download → status verification E2E.
- Runtime cross-sector/scope denial using synthetic HR accounts.
- Physical Android camera/OCR acceptance.
- Physical PVC/office printer, duplex and QR scan acceptance.
- Real FCM delivery, foreground/background behavior and revocation.
- MFA enrollment/login/recovery drill after adding the encryption secret.
- Encrypted backup/restore drill with measured RPO/RTO. AES-256-GCM envelope code and tamper/wrong-key tests exist, but D1 export, R2 upload and restore are not configured.
- Official Iraqi national-card secure NFC integration.

## Safety
This report is Preview-only. No Production resources or employee records were changed. No synthetic or real employee/badge records were inserted into Preview during these checks.
