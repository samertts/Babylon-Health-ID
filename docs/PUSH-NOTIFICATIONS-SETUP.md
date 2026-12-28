# Badge portal browser push notifications
# إشعارات الهاتف المجانية لمنصة الباج

## Behavior and cost

- Employees use the existing website as an installable Progressive Web App (PWA); no separate Android application is required.
- Delivery uses Firebase Cloud Messaging (FCM) Web Push. Firebase does not charge per push message, but internet/data usage and Cloudflare hosting/account limits still apply.
- This is **not SMS** and does not send a message to a phone number through the mobile carrier. It reaches the browser/PWA device that the employee explicitly registers.
- Telegram is not included in this implementation. It can be added later as a separate opt-in channel.
- Push delivery is best-effort. A device that is offline, has notifications disabled, or has revoked permission may not receive the notification. A successful FCM API response means accepted by FCM, not confirmed read by the employee.
- Each employee may register up to five active devices. The employee can disable a device from the badge request page; an administrator deactivating an employee also deactivates that employee’s push subscriptions.

## Firebase project setup (one-time)

1. Create or select a Firebase project dedicated to the badge portal.
2. In Firebase Console, add a Web App and copy its public web configuration: apiKey, authDomain, projectId, messagingSenderId, and appId.
3. In Project settings → Cloud Messaging → Web Push certificates, generate a VAPID key pair. Keep the public key for the Worker variable FIREBASE_VAPID_KEY.
4. In Google Cloud Console for the same project, enable **Firebase Cloud Messaging API (V1)**.
5. Create a service account with the least privilege required to send FCM messages (Firebase Cloud Messaging API Admin). Download its JSON key once and protect it as a server-side secret. Never place it in public assets, GitHub, or screenshots.

## Cloudflare Worker configuration

Set these public Worker variables:
- FIREBASE_API_KEY
- FIREBASE_AUTH_DOMAIN
- FIREBASE_PROJECT_ID
- FIREBASE_MESSAGING_SENDER_ID
- FIREBASE_APP_ID
- FIREBASE_VAPID_KEY

Set these Worker secrets:
- FCM_SERVICE_ACCOUNT_JSON: the complete service-account JSON file content.
- PUSH_TOKEN_ENCRYPTION_KEY: a random secret of at least 32 characters used to encrypt Firebase Installation IDs (FIDs) before D1 storage.

Generate the encryption secret locally with a password manager or a cryptographically secure generator. Do not send either secret in chat or commit them to GitHub.

Example commands (run from the repository root; enter values locally when prompted):
    npx wrangler secret put FCM_SERVICE_ACCOUNT_JSON
    npx wrangler secret put PUSH_TOKEN_ENCRYPTION_KEY

Set the six public variables in the Cloudflare Worker Variables section. Do not use production credentials in Preview. Configure separate Firebase credentials and variables for Preview if testing there.

## Database

Apply migration 0004_push_subscriptions.sql to the intended D1 database (production binding: babylon-health-id-db; preview binding: babylon-health-id-staging) only after:
1. taking a D1 backup/export;
2. verifying the database name and ID;
3. checking that migrations 0001–0003 are already applied.

Do not run a remote migration against production from an unverified terminal or Preview configuration.

## Employee workflow

1. Employee opens the portal over HTTPS on Android Chrome.
2. Employee completes the existing roster identity match.
3. In the badge request form, employee chooses **تفعيل إشعارات الهاتف** and grants browser permission.
4. The browser obtains a Firebase Installation ID (FID) and submits it with the short-lived employee verification token.
5. The Worker encrypts the Firebase Installation ID (FID) and associates it with that employee record.
6. On request submission, approval, rejection, and badge-print completion, the Worker attempts to send a generic notification without national ID, portrait, job details, or rejection notes.

The employee may submit the badge request without enabling push. Push is opt-in and never blocks the badge workflow. The employee can also select “إيقاف إشعارات هذا الهاتف” to revoke the current browser registration.

## PWA installation

- On Android Chrome, use the page's install button when the browser offers it; otherwise open Chrome menu → Install app / Add to Home screen.
- The service worker caches only the public static shell. It bypasses every /api/ URL and never caches employee data, national IDs, portraits, or admin responses.
- On iPhone/iPad, Web Push requires a supported iOS version and adding the website to the Home Screen; test on actual devices before promising support.
- Browser support varies. Android Chrome is the initial acceptance target.

## Operational and security notes

- Firebase Installation IDs (FIDs) are encrypted at rest by the Worker using AES-GCM. Only FID hashes are used for uniqueness.
- The service-account JSON and encryption key are never returned by the public configuration endpoint. The implementation uses the current FID-based register/onRegistered/unregister APIs rather than deprecated getToken/deleteToken calls.
- Push sends are best-effort and must never roll back a badge request or approval if FCM is temporarily unavailable.
- Invalid/unregistered Firebase Installation IDs (FIDs) are deactivated.
- Logs store event type, status, and error code only; no message body, phone number, national ID, or Firebase Installation ID (FID).
- Notifications contain only generic status text. Employees must sign in or revisit the portal for details.
- No SMS or WhatsApp messages are sent by this feature.

## Acceptance checks

- HTTPS and service-worker registration succeed.
- Firebase web config is returned only when the full push sender configuration is present.
- A verified employee can opt in and register one or more devices.
- Duplicate FID registration updates the existing subscription rather than creating duplicates.
- Request submission, approval, rejection, and print completion attempt generic push delivery.
- Missing Firebase configuration does not break badge workflows.
- FCM invalid-FID responses deactivate stale subscriptions.
- Cache Storage contains no /api/ responses or private data.
