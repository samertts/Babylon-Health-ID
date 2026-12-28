# Optional NFC Reading — Iraqi Unified National ID
# قراءة NFC اختيارية للبطاقة الوطنية العراقية الموحدة

Status: **Architecture approved for discovery; implementation gated on physical-card protocol validation.**
Branch: `feature/iraqi-national-id-nfc-design`

## 1. Product decision

NFC is an optional convenience path. It must never become a prerequisite for a badge request.

The employee can choose:
1. **Read card with NFC** — Android phone with NFC and a compatible Iraqi card.
2. **Scan card with camera (OCR)** — current browser flow.
3. **Enter details manually** — followed by the same server-side employee-roster match.

All paths converge on the same backend identity-match decision. An NFC read does not bypass the employee registry, HR approval, or badge approval.

## 2. What the supplied card reference tells us

The supplied reference image shows the Iraqi unified national ID card front and back and labels a microprocessor chip, national ID number, card body number, family number, portrait, security features, and MRZ.

External country-information material describes the Iraqi card as having an embedded RFID chip and distinguishes the 12-digit national identifier from the separate chip access number and family number. This is useful background, not an implementation specification. The exact chip application, protocol, access-control inputs, data-group layout, and supported card generations must be verified against authorized physical cards and official documentation before shipping a reader.

**Do not treat the printed card serial/body number, family number, national ID number, and chip access number as interchangeable.** Never guess which printed field is the chip key.

## 3. Browser limitation and required client

The current product is a web application. Browser Web NFC exposes NDEF-level operations and does not expose the low-level ISO-DEP/APDU protocol needed for secure electronic identity-document reading. Therefore the browser page cannot reliably read the Iraqi identity chip directly.

Android exposes `IsoDep` for ISO 14443-4 transport, but the app must implement the correct higher-level protocol. This requires a small native Android companion (Kotlin) or a separately validated official reader. The browser-only application remains the fallback.

References:
- MDN Web NFC: https://developer.mozilla.org/en-US/docs/Web/API/Web_NFC_API
- Android IsoDep: https://developer.android.com/reference/android/nfc/tech/IsoDep
- Android advanced NFC: https://developer.android.com/develop/connectivity/nfc/advanced-nfc

## 4. Target user journey

1. Employee opens the public badge portal.
2. Chooses **قراءة البطاقة عبر NFC (اختياري)**, **تصوير البطاقة**, or **إدخال البيانات يدوياً**.
3. If NFC is selected, the portal opens the signed Android companion app using a verified Android App Link / intent. If unavailable, show a clear fallback to camera OCR or manual entry.
4. Companion app explains the data to be read and requests explicit user action. NFC is enabled only while the read session is active.
5. Employee holds the card against the phone. The app reads only the approved data groups required for identity matching and, if separately approved, the portrait.
6. The app validates the chip data cryptographically where the issuing authority's trust material and supported protocol allow it. It reports verification status distinctly from mere successful data extraction.
7. Employee reviews the extracted fields and portrait locally and chooses what to share.
8. Companion app returns a short-lived, one-time, signed payload to the portal. Do not pass data through an untrusted third-party website or long-lived custom URL query string.
9. Backend validates payload signature, nonce, expiry, audience, schema version, and replay status; then matches national ID + normalized full name against the employee roster.
10. If matched, backend issues the existing short-lived, one-use badge-request token. Employee selects/accepts the portrait and submits the badge request.
11. If NFC fails or is unavailable, the employee can immediately switch to OCR/manual flow without losing the form.

## 5. Data minimization

Default NFC payload should contain only:
- national identifier (transient input to server-side HMAC matching);
- normalized name fields required for matching;
- document/chip read result metadata;
- cryptographic authenticity result and validation profile/version;
- optional portrait only after explicit employee choice.

Do not collect or transmit by default:
- fingerprints;
- iris templates or images;
- religion, tribe, family records or unrelated civil-status fields;
- full raw chip dumps / all data groups;
- MRZ or chip access secrets after the read session;
- raw national identifier in application logs, analytics, URLs, crash reports, or audit details.

The chip access number / CAN / access key must be treated as a secret. Keep it in memory only for the NFC session, never log or persist it, and never send it to the badge API.

The portrait extracted from the chip must be previewed locally. The employee chooses whether to use it as the badge portrait or take/upload a different photo. Do not silently replace the employee's selected portrait.

## 6. Cryptographic and protocol requirements

Before implementing the production reader, obtain an authorized technical specification or validate all of the following using authorized test cards:
- RF technology and ISO 14443 / ISO-DEP compatibility;
- application identifier and file-selection flow;
- exact access-control protocol and key derivation inputs;
- whether the printed access number is CAN, a document number, or a proprietary key;
- supported PACE/BAC variant, if applicable; do not assume either;
- data groups that actually exist on Iraqi cards and their encoding;
- portrait format, dimensions, and extraction behavior;
- SOD / signed data availability and signature verification requirements;
- issuing authority CSCA/DS certificates or another official trust-anchor distribution mechanism;
- behavior across card generations and issuance dates.

A successful APDU exchange or successful file read is **not** proof that the chip is authentic. If cryptographic signature validation cannot be completed, the UI must say **بيانات مقروءة — لم يتم التحقق تشفيرياً من أصالة الشريحة** and must not display a green verified badge.

Never brute-force access keys, bypass access controls, or rely on undocumented secrets. No chip writes or modification commands are permitted; the reader is read-only.

## 7. Android companion requirements

- Kotlin; native Android NFC APIs using `IsoDep` where confirmed.
- NFC permission and feature declaration; detect devices without NFC and expose a graceful fallback.
- All card I/O off the main thread; bounded timeout, cancellation, tag-loss handling.
- No persistence of raw chip data, access keys, biometrics, or card images.
- Clear consent screen, progress, cancel, retry, and read-result review.
- Strict payload schema and size limits; signed one-time handoff to the web portal.
- No broad storage, contacts, microphone, or location permissions.
- Pin only the required portal origin and validate App Link association.
- Build reproducibly and sign release artifacts; publish source and dependency licenses.

## 8. Backend contract (proposed; not active yet)

Suggested endpoint: `POST /api/employee/nfc-exchange`

Required controls:
- short-lived server-issued nonce bound to a read session;
- signed companion-app assertion with key rotation / revocation;
- audience = exact production portal origin;
- expiry <= 2 minutes for the handoff assertion;
- one-time nonce consumption and replay protection;
- strict versioned JSON schema and field allowlist;
- national identifier transformed to HMAC immediately and never stored raw;
- audit only outcome, method, key ID, timestamp, and correlation ID (no PII);
- rate limits by session and network source;
- reject unsigned, expired, replayed, oversized, or wrong-audience payloads.

Do not accept an arbitrary JSON object from a browser and call it NFC verified. The backend must distinguish a signed native-reader assertion from OCR/manual input.

## 9. Compatibility and acceptance matrix

Test with authorized cards and devices:
- multiple card issuance generations;
- Android NFC device models and Android versions;
- NFC disabled / unavailable;
- card moved away mid-read;
- invalid access input and locked/rejected chip;
- malformed or truncated data groups;
- signature chain valid, invalid, expired, and unavailable;
- duplicate/replayed handoff;
- no internet during local read, followed by retry;
- Arabic/Kurdish names and Arabic/Western digits;
- portrait absent, corrupt, or unexpectedly large;
- employee not in roster and inactive employee.

Release gate:
- 100% of test cases must fail closed for invalid signature, replay, expired nonce, or roster mismatch.
- No national-ID or biometric data in logs.
- p95 NFC read target <= 8 seconds on validated supported cards/devices (measure, do not assume).
- At least 95% successful reads on the explicitly supported card/device test matrix before enabling the feature for general use.
- NFC failure must never block OCR/manual submission.

## 10. Implementation phases

**Phase A — protocol discovery (current):** confirm official protocol and data access using authorized cards; no production NFC claim.

**Phase B — Android proof of concept:** detect card, establish ISO-DEP, perform authorized read, parse only approved fields, verify cryptographic data where possible. No backend integration yet.

**Phase C — signed handoff:** one-time nonce and signed payload, strict backend verification, audit and replay tests.

**Phase D — portal UX:** optional NFC button, clear device support check, app-link handoff, OCR/manual fallback.

**Phase E — pilot:** limited approved staff, test matrix, security review, documented consent and retention policy.

## 11. Current implementation status

- [x] Product requirement documented: NFC is optional.
- [x] Browser limitation documented.
- [x] Data minimization and security gates documented.
- [ ] Official Iraqi card protocol confirmed.
- [ ] Physical-card test matrix completed.
- [ ] Android reader proof of concept validated.
- [ ] Cryptographic trust chain verified with official trust anchors.
- [ ] Signed handoff and backend replay protection implemented.
- [ ] Portal NFC button and Android App Link implemented.
- [ ] Pilot and security approval completed.

No claim is made that NFC reading is implemented or tested in the current web application.
