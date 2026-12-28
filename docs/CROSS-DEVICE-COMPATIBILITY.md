# Cross-device and computer compatibility standard
# معيار التوافق مع الهواتف والحواسيب

Status: implementation baseline added; compatibility is **targeted, not yet certified**. A device/browser matrix must be tested before claiming universal support.

## Product requirement

The public employee workflow must work without installing an application on:
- Android phones and tablets;
- iPhone and iPad;
- Windows 10/11 desktops and laptops;
- macOS computers;
- Linux desktops and laptops;
- Chromebooks and supported ChromeOS devices.

Administrative workflows must be usable on desktop and tablet. Employee request flow must be comfortable on narrow phone screens.

## Delivery approach

1. **Responsive web app first.** One codebase and one URL; no mandatory app-store installation.
2. **Progressive Web App (PWA).** Add install metadata and an optional service worker. Installation is progressive enhancement and must not be required.
3. **Native capabilities are optional.** Camera, file picker, printing, and NFC availability differ by OS/browser. Feature-detect rather than infer solely from user-agent.
4. **Graceful fallback.** If camera is unavailable, allow selecting an image where the flow supports it and preserve manual entry. If NFC is unavailable, use OCR/manual. If PWA install is unavailable, continue in the browser.
5. **API remains online-first.** The service worker caches only the public static shell. It must never cache /api responses, staff data, national IDs, portraits, administrative pages, or authentication responses.

## Browser support targets

| Platform | Primary browser target | Required fallback |
|---|---|---|
| Android | Current Chrome | Current Firefox / Samsung Internet where supported |
| iOS / iPadOS | Current Safari | Other iOS browsers; use Safari engine capabilities |
| Windows | Current Edge and Chrome | Firefox ESR/current |
| macOS | Current Safari and Chrome | Firefox |
| Linux | Current Firefox and Chromium | Browser file upload if camera APIs unavailable |
| ChromeOS | Current Chrome | File upload |

Target policy: current stable release and previous major release where the OS vendor still supports it. Do not promise support for obsolete browsers or modified enterprise browsers without testing.

## Feature behavior

### Camera
- Require HTTPS (or localhost during development) and explicit browser permission.
- Use `navigator.mediaDevices.getUserMedia` only after a user gesture.
- Use `playsinline` on video for iOS.
- Handle denied permission, missing camera, camera already in use, and device rotation.
- Always stop media tracks after capture, cancel, or navigation.
- Offer file selection as a fallback. Never block the request solely because a camera is absent.

### OCR
- OCR is a convenience, not identity proof.
- Do not assume identical OCR speed or memory across phones and computers.
- Show progress and allow cancellation/retry; keep manual correction available.
- Load large OCR language data only when the employee explicitly starts scanning.
- Avoid sending the national ID image to third-party OCR services.

### Printing
- Use browser print and a dedicated print stylesheet.
- Badge physical size: 54 × 86 mm.
- Test Chromium, Edge, Firefox, Safari, common office printers, and PDF print-to-file.
- Browser print dialogs and margins are OS-controlled; guide the user to disable fit-to-page when exact size is required.
- Provide PDF export only after validating font embedding, Arabic shaping, RTL layout, and physical dimensions.

### PWA / offline
- PWA installation is optional and browser-dependent; iOS installation is performed through Safari's Share menu, not a universal install prompt.
- Cache only static shell assets. Do not cache API calls or private content.
- Offline mode currently means the shell may open; employee verification, submission, admin actions, and private file operations still require the online backend.
- Show an offline state rather than pretending a request was submitted.

### NFC
- Browser NFC is not a universal cross-platform solution for secure identity-chip APDU access.
- Iraqi national ID NFC reading remains an optional Android companion-app capability, pending protocol and physical-card validation.
- NFC must never be required for badge application.

## Accessibility and input
- Arabic RTL is the default; preserve correct LTR rendering for IDs, email addresses, and numeric identifiers.
- Keyboard-only operation for administrative screens.
- Visible focus, semantic labels, status announcements, adequate contrast, and touch targets.
- Respect reduced-motion preferences.
- Do not rely on color alone for success/error state.
- Test browser zoom at 200% and 400%, narrow viewports, landscape phones, and tablet split-screen.

## Security boundaries
- HTTPS required for production camera and secure cookies.
- No private data in service-worker caches, browser local storage, URL query strings, or analytics.
- Authentication and authorization remain server-side.
- Public employee access remains no-login as previously decided; admin/HR accounts remain protected.
- A PWA is not a substitute for access control or secure server storage.

## Acceptance matrix

Before release, test each supported browser/platform pair for:
- first page load and refresh;
- public employee verification;
- file upload and image processing;
- camera permission grant/deny/revoke;
- RTL and Arabic text shaping;
- numeric input with Arabic and Western digits;
- session login/logout and role-based access;
- admin tables and forms at tablet/desktop widths;
- 54 × 86 mm badge print and PDF output;
- offline shell behavior and no offline submission false-success;
- no API/private response stored in Cache Storage;
- keyboard and screen-reader basics;
- service-worker update and rollback behavior.

Release criteria:
- No critical workflow failure on any declared supported platform.
- No private API response or PII found in Cache Storage.
- 100% pass for authentication/authorization and request-submission security tests.
- Visual QA at 360px, 390px, 768px, 1024px, and 1440px widths.
- Physical badge output within ±1 mm after printer calibration.
- At least two real devices per mobile OS family and two desktop browser engines in pilot testing.

## Current change record

- Added PWA manifest and install metadata.
- Added service worker that caches only public static shell resources and bypasses all `/api/` requests.
- Added SVG app icon.
- Added optional service-worker registration and basic capability detection.
- Existing camera flow already uses `getUserMedia`; it must still be exercised on real iOS/Android devices.
- No real-device browser matrix has been executed in this change. Do not describe this as universal compatibility certification.
