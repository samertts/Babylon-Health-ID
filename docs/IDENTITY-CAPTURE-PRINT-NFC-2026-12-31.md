# Identity Capture, Portrait Quality, Print Sizes and NFC — 2026-12-31

## Portrait image quality

The employee photo is evaluated locally in the browser before upload:
- Minimum image dimensions: at least 480 px on each side and 500,000 total pixels.
- Rejects very dark, overexposed, very low-contrast, and strongly blurred images using luminance and Laplacian-variance heuristics.
- Uses the browser FaceDetector API only where available. If unavailable, the employee must explicitly confirm that the face is clear and unobstructed.
- The application does not identify a person from their face, create a face template, or use facial recognition to authenticate identity.
- The original photo is still sanitized server-side to strip metadata before private storage.

These are screening heuristics, not a certified biometric quality standard. They require calibration against representative phone cameras and portrait conditions in the pilot. A manual confirmation remains necessary on browsers without FaceDetector.

## Print-size presets

The protected print preview now offers allowlisted sizes:
- CR80 / ID-1: 53.98 × 85.60 mm (default)
- Nominal: 54 × 86 mm
- 60 × 90 mm
- 70 × 100 mm
- Custom: width 45–100 mm and height 60–140 mm, validated server-side; invalid values fall back to CR80.

The chosen dimensions are validated against a fixed preset list and applied to both front and back. The print page exposes the selected size and preserves the existing two-sided preview, 10 mm punch-safe area, and QR placement.

Changing dimensions scales the approved design artwork. It does not automatically re-layout individual text and images inside a design. Every non-CR80 format therefore requires a separately checked/approved design and a physical print calibration before official use. Browser print scaling must be set to 100% with browser margins disabled.

## NFC scope

The current web UI adds a capability check and an NDEF reader using Web NFC when the browser supports it (typically supported Android Chrome devices over HTTPS). It reads public NDEF text records only and appends them to the review area; it does not auto-verify identity.

The Iraqi National ID chip is explicitly covered by Iraqi Instruction No. 1 of 2017, Article 1(2): the electronic chip stores information that cannot be accessed or read except through a card reader ([official Iraqi legislation database](https://iraqld.msla.iq/legislations/showlegislation?lawbookid=37152)). Secondary country-information sources describe the chip as RFID and mention a printed access number, but they do not establish the exact application protocol, APDU sequence, cryptographic access-control scheme, or authorized data groups. Web NFC NDEF does not expose generic secure smart-card APDU access. The present implementation is therefore not a national-card chip reader.

A community proof-of-concept exists at [imadradhi/NI-Reader](https://github.com/imadradhi/NI-Reader); its README claims Android/JMRTD-based reading of Iraqi National ID chip data using PACE/BAC concepts. It is not an issuer-approved SDK, and no root LICENSE file was present when checked, so its source was not copied or integrated. Treat it only as an unverified research lead.

A genuine national-card NFC integration requires:
1. Official card technical documentation from the issuing Iraqi authority.
2. The supported contactless protocol (for example ISO/IEC 14443 / ISO-DEP) and APDU/application specification.
3. Documented access-control and cryptographic authentication method, plus authorized credentials or SDK.
4. A native Android component or approved reader SDK if the card uses protected APDUs; the PWA can communicate with a controlled native bridge only after that integration is approved.
5. Test cards and a legally approved test procedure. Do not brute-force keys or attempt to bypass card access controls.

OCR remains a local fallback and is not proof of authenticity. The app does not store an image of the national ID card.

## Validation status

- Worker validation and all Python regression tests passed on the feature branch's current CI head.
- Gitleaks and CodeQL passed on that head.
- Preview D1 migration 0015 was applied and read back.
- Physical camera/OCR tests, print calibration and QR scanning, and real FCM delivery require a real Android phone and printer. They are not claimed passed.
