# Firebase, FCM and Push-Key Operations — Al-Hashimiyah Health Sector ID

## What Firebase is used for

Firebase is an auxiliary service in this system, not the system-of-record database.

- Firebase Analytics: optional, starts only after explicit consent and can be disabled later.
- Firebase Cloud Messaging (FCM HTTP v1): web push notifications for badge-request status.
- Employee, badge, permissions, audit, and organization records remain in Cloudflare D1.
- Private portraits and badge artwork remain in private Cloudflare storage.
- Firestore, Realtime Database, Firebase Authentication, and Firebase Storage are not required by the current architecture.

## Verified Firebase project state

The connected Firebase Console session showed project `babylon-health-id`, FCM HTTP v1 enabled, sender ID `575751846531`, a Web Push VAPID public key, and the Spark no-cost plan. This confirms console configuration exists; it does not prove end-to-end delivery from the deployed Worker.

## Cloudflare Preview secret gap

The named environment Worker `babylon-health-id-preview` currently has only these secret bindings:
- `BADGE_QR_SECRET`
- `BOOTSTRAP_SECRET`
- `NATIONAL_ID_PEPPER`
- `PUSH_TOKEN_ENCRYPTION_KEY`

This named environment is separate from the Git-integration PR Preview. The current Git-integration Preview version exposes Firebase secret binding names (`FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_MEASUREMENT_ID`, `FIREBASE_VAPID_KEY`, and `FCM_SERVICE_ACCOUNT_JSON`), but binding names do not prove the stored values are valid. The PR Preview `/api/public/push-config` returned `enabled=false`; Firebase Web App config and VAPID are present, but either the FCM service-account secret or the push-token encryption secret is absent/invalid. The current PR Preview diagnostic response does not yet expose which one; the latest source adds safe readiness flags for that purpose. The named environment worker remains missing these Firebase bindings:
- `FIREBASE_API_KEY`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_MESSAGING_SENDER_ID`
- `FIREBASE_APP_ID`
- `FIREBASE_MEASUREMENT_ID` (needed for Analytics)
- `FIREBASE_VAPID_KEY`
- `FCM_SERVICE_ACCOUNT_JSON`
- `ADMIN_MFA_ENCRYPTION_KEY` (required to encrypt TOTP secrets for privileged accounts)

The Production Worker has bindings with these names, but secret values were not read or copied. The Worker code uses `FCM_SERVICE_ACCOUNT_JSON`; a separate binding named `FIREBASE_SERVICE_ACCOUNT_JSON` is not read by the current sender implementation.

### Configure Preview safely

In Cloudflare Dashboard → Workers & Pages → `babylon-health-id-preview` → Settings → Variables and Secrets, add the Preview values above. Obtain the public Firebase Web App config from Firebase Console → Project settings → General → Your apps. Obtain a dedicated service-account credential for the Firebase project and store its JSON only as the secret `FCM_SERVICE_ACCOUNT_JSON`.

Do not paste service-account private keys, encryption keys, or other secrets into ChatGPT, GitHub, source files, or issue comments. Ensure the service-account `project_id` equals `FIREBASE_PROJECT_ID` and that it has the minimum permission needed to send FCM messages. Do not reuse Production secrets by reading or exporting them from the Worker.

The public Web App config and VAPID public key are not private credentials, but should still be set only in the intended Preview environment. Firebase API keys must be restricted to the intended APIs and application origins where possible.

## Employee-verified notification test

The employee can:
1. Verify their employee number and national ID against the roster.
2. Grant browser notification permission.
3. Register the current device.
4. Use “إرسال إشعار تجريبي لهذا الهاتف”.

The new `POST /api/employee/push/test` route requires the short-lived employee verification token and an active device registration. It sends a data-only test message to that employee's active devices. The API response confirms FCM accepted the send; the person must still confirm that the notification appeared on the physical device. A successful API response is not proof of display or delivery.

Notification payloads must not contain national IDs, phone numbers, portrait URLs, badge numbers, or other employee data. Only generic status text and same-origin navigation are allowed.

## Versioned push-token encryption and rotation

Migration `0015_push_token_key_version.sql` adds `token_key_version`; existing rows default to `legacy` and remain decryptable using `PUSH_TOKEN_ENCRYPTION_KEY`. This additive migration was applied and read back on the isolated Preview D1 on 2026-12-31. The Preview subscription table had zero device registrations at migration time. Migration `0016_admin_totp_mfa.sql` was also applied to Preview, where the users table was empty. `ADMIN_MFA_ENCRYPTION_KEY` is not yet configured, so MFA enrollment remains blocked until that secret is added. Production was not modified.

A controlled V2 rotation is implemented as a system-admin-only, audited batch operation:
- Add secret `PUSH_TOKEN_ENCRYPTION_KEY_V2` with at least 32 random characters.
- Set non-secret Worker variable `PUSH_TOKEN_ENCRYPTION_ACTIVE_VERSION=v2` only after the V2 secret exists. New registrations then use V2 while old rows continue decrypting with their recorded version.
- Apply migration 0015 to the isolated Preview D1 before deploying this code.
- Press “ترحيل دفعة من رموز الإشعارات” repeatedly. Each request migrates at most 50 rows and records an audit event.
- Continue until the response says `complete=true` and `remaining=0`.
- Test a real notification from a registered device.
- Retain the legacy key for the agreed rollback/backup window. Remove it only after the database backup is verified and no legacy ciphertext remains.

Never change the active version before the V2 secret is present. Never delete the legacy key while any row still has `token_key_version='legacy'`. Do not run this rotation against Production without a separately approved change window and a tested backup.

## Firebase identifier lifecycle

Firebase's current documentation recommends Firebase Installation IDs (FIDs) for new registration management and says FIDs and legacy registration tokens are co-supported. This implementation still uses the legacy Web Messaging registration-token flow and HTTP v1 `token` target. The client now refreshes that token after a verified employee session and when the app resumes. A move to FIDs is deliberately a separate migration: it must change the client registration API, stored identifier type, and server send payload to `fid` together, then pass end-to-end delivery tests before legacy rows are retired.

## Operational limits

- FCM registration tokens are treated as credentials: they are hashed for lookup and encrypted at rest.
- The server caps each employee at five active devices.
- When the employee verifies their identity, and when the app returns to the foreground, the web client refreshes the current FCM registration token and uploads it again without prompting for notification permission. This updates the server-side registration timestamp and replaces stale token values.
- Unregistered/expired FCM tokens are deactivated when FCM returns the appropriate invalid-registration response.
- FCM is not SMS and is not guaranteed to display if the browser, OS, notification permission, battery policy, or network blocks it.
- The web client uses the current registration-token API. Firebase documents a transition toward Firebase Installation IDs; do not switch identifier types without verifying the matching server send contract and migration plan.

## Outstanding physical validation

The Firebase Console is configured, but Preview is not yet FCM-ready because its Firebase bindings are absent. Real delivery, foreground/background behavior, revocation, stale-token cleanup, and the V2 rotation drill must pass on a real Android device before Production release.


## Employee in-app notification inbox

Migration `0019_employee_notifications.sql` adds a private employee-scoped inbox in D1, independent of FCM. Employees can review badge status updates in the portal when browser push is disabled or delivery fails.

- Approval and rejection notifications are inserted in the same D1 batch as the review state transition and audit record.
- The ready-for-pickup notification is inserted in the same D1 batch as the approved-to-printed transition and audit record.
- A unique deduplication key prevents duplicate inbox items on retried transitions.
- Employees re-verify using the existing live national-card capture and roster match. The short-lived token is sent in the `X-Employee-Verification` header, never in a URL.
- Reads and read-state updates are scoped to the verified employee. Tokens expire using the existing verification TTL; employees can re-verify to access the inbox again.
- Notification text contains no national ID, phone number, portrait URL, or other sensitive employee data.
- Existing pending requests and active badges no longer block identity verification; request creation retains its transactional duplicate checks.
- Notifications remain in D1 pending a separately approved retention policy. This migration does not delete existing employee or badge records.
