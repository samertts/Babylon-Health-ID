# Firebase Analytics integration
# تكامل Firebase Analytics

The portal uses the existing Firebase project for aggregate web usage analytics. Analytics remains **off until the visitor explicitly opts in**. Firebase Auth is not used by this integration, so authDomain is not a readiness dependency.

## Privacy behavior
- A first-time visitor sees an Arabic consent panel with separate accept and reject actions.
- Rejecting analytics does not affect login, badge requests, printing, offline mode, or push notifications.
- Consent is stored locally as `babylon_analytics_consent_v1`.
- Firebase Analytics is loaded only after consent and only when the Analytics measurement ID is configured.
- Never send employee names, national IDs, job numbers, phone numbers, portraits, badge details, verification tokens, or other personal data to Analytics.
- Advertising storage, ad user data, and ad personalization remain denied.

## Web Push
The portal reuses its existing Firebase Cloud Messaging implementation:
- `public/push.js` handles employee opt-in registration and device revocation.
- `public/sw.js` handles background notifications and notification clicks.
- `src/index.js` exposes public Firebase web configuration, encrypts registration tokens at rest, and sends generic status notifications through FCM HTTP v1.
- Production D1 already contains the push-subscription and FCM-token migrations.

## Architecture and data protection
Cloudflare D1 remains the system of record for employees, accounts, badge requests, permissions, and audit history. Firebase is not used as a second employee database or file store. Do not commit service-account JSON, private keys, VAPID private keys, or token-encryption keys.

## Production acceptance
1. Confirm the Worker public configuration endpoint returns the Firebase web configuration and VAPID public key without exposing server credentials.
2. Confirm push is enabled only when the FCM sender and token-encryption configuration are present.
3. Verify Analytics acceptance and rejection in a browser; rejected consent must produce no Analytics network requests.
4. Verify accepted Analytics traffic in Firebase DebugView.
5. Test Android Chrome push registration, foreground/background delivery, revocation, and invalid-token cleanup on a real authorized device.
6. Confirm notifications contain generic status only and never employee data.
7. Test offline PWA behavior and confirm private API responses are never cached.

A successful build or FCM API response alone does not prove delivery to a device.
