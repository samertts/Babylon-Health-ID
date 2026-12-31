# Firebase Analytics integration
# تكامل Firebase Analytics

The portal uses the existing Firebase project `babylon-health-id` for aggregate web usage analytics. Analytics is **off until the visitor explicitly opts in**.

## Privacy behavior

- A first-time visitor sees a consent panel in Arabic with separate accept and reject actions.
- Rejecting analytics does not affect login, badge requests, printing, offline mode, or push notifications.
- The consent choice is stored locally in the browser under `babylon_analytics_consent_v1`.
- Analytics is loaded only after consent is granted. The Firebase configuration is public web-app configuration; it is not a service-account credential.
- Do not add employee names, national IDs, job numbers, phone numbers, portraits, badge data, verification tokens, or other personal data to Analytics events or user properties.
- No advertising or ad-personalization consent is granted by this integration.

## Web Push

The repository already contains Firebase Cloud Messaging Web Push support:
- `public/push.js` handles opt-in registration and device revocation.
- `public/sw.js` handles background notifications and notification clicks.
- `src/index.js` exposes the public push configuration endpoint, encrypts registration tokens at rest, and sends generic status notifications through FCM HTTP v1.
- Migrations `0004_push_subscriptions.sql` and `0005_fcm_registration_tokens.sql` provide the subscription storage schema.

Push requires the existing Cloudflare Worker configuration documented in [PUSH-NOTIFICATIONS-SETUP.md](./PUSH-NOTIFICATIONS-SETUP.md). The Firebase VAPID public key, FCM service-account JSON, and push-token encryption key must be configured in Cloudflare; never commit them to Git or place them in browser assets.

## Validation before production

1. Confirm the deployed Worker has the seven public Firebase web-app configuration values, including the Analytics measurement ID, plus the server-side FCM settings and the required server-side secrets.
2. Confirm the production D1 database has migrations 0004 and 0005 applied exactly once.
3. Test Analytics with consent accepted and verify events appear in Firebase Analytics DebugView.
4. Test consent rejection and verify no Analytics requests are sent.
5. Test Android Chrome push registration, foreground delivery, background delivery, device revocation, and invalid-token cleanup.
6. Confirm notification payloads contain generic status only and never include employee data.
7. Test offline PWA behavior and ensure no private API response is cached.

A code change or a successful FCM API response alone does not prove that a notification was delivered to or read by an employee.
