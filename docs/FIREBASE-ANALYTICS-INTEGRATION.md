# Firebase Analytics integration
# تكامل Firebase Analytics

The site owner has authorized aggregate Firebase Analytics for operational measurement. Analytics is enabled by default when the public Firebase measurement ID is configured. A visitor does not need to approve an opt-in prompt before the analytics module starts. A persistent privacy-settings control remains available to disable or re-enable Analytics on that browser.

## Privacy behavior
- Analytics starts automatically under the site owner's deployment authorization; this is an operator configuration decision, not a claim that the owner has consented on behalf of every data subject.
- The first visit does not display a blocking consent prompt.
- Visitors can disable Analytics from the persistent **إعدادات الخصوصية** control. The choice is stored locally as `babylon_analytics_preference_v1`.
- Analytics uses a sanitized page-path allowlist. Unknown or dynamic paths are reported only as `/other`; query strings, fragments, employee identifiers, and dynamic route segments are not sent as page paths.
- The page title is a fixed generic product title, not a user or employee name.
- Never send employee names, national IDs, job numbers, phone numbers, portraits, badge details, verification tokens, authentication data, or other employee records to Analytics.
- Analytics is not an authentication, authorization, attendance, or employee-monitoring system.
- Firebase Analytics may still process technical metadata and pseudonymous identifiers under Google's service behavior. Do not describe it as fully anonymous or as collecting no personal data.
- Advertising features and advertising identifiers are not deliberately enabled by this integration. No advertising or personalization events are part of the application design.

## Web Push
The portal reuses its existing Firebase Cloud Messaging implementation:
- `public/push.js` handles employee notification opt-in registration and device revocation.
- `public/sw.js` handles background notifications and notification clicks.
- `src/index.js` exposes public Firebase web configuration, encrypts registration tokens at rest, and sends generic status notifications through FCM HTTP v1.
- Production D1 already contains the push-subscription and FCM-token schema.
- Analytics activation does not grant notification permission and does not register a push subscription.

## Architecture and data protection
Cloudflare D1 remains the system of record for employees, accounts, badge requests, permissions, and audit history. Firebase is not used as a second employee database or file store. Do not commit service-account JSON, private keys, VAPID private keys, or token-encryption keys.

The site owner's authorization permits the platform operator to configure Analytics. It does not, by itself, settle any separate notice, lawful-basis, retention, or data-subject obligations that may apply to employees or visitors. Before public rollout, publish the privacy notice and confirm the applicable Iraqi and contractual requirements. Keep the opt-out available regardless.

## Production acceptance
1. Confirm the Worker public configuration endpoint returns the Firebase web configuration and measurement ID without exposing server credentials.
2. Confirm Analytics starts only when a valid measurement ID is configured and never blocks portal startup when Firebase is unavailable.
3. Verify first-visit Analytics initialization and that the privacy-settings control can disable and re-enable collection.
4. Verify only allowlisted page paths and a generic title are sent; dynamic paths collapse to `/other`.
5. Verify no employee identity, national ID, job number, phone, portrait, badge or authentication data is sent.
6. Verify accepted Analytics traffic in Firebase DebugView.
7. Test Android Chrome push registration, foreground/background delivery, revocation, and invalid-token cleanup on a real authorized device.
8. Confirm notifications contain generic status only and never employee data.
9. Test offline PWA behavior and confirm private API responses are never cached.

A successful build or FCM API response alone does not prove delivery to a device.
