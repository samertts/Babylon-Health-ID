# Privileged Account MFA Operations

## Enforcement

System administrator and HR manager accounts require TOTP MFA:
- If MFA is enabled, password login creates a short-lived challenge; no authenticated session is issued until the second factor passes.
- If MFA is not yet enrolled, password login creates a restricted setup session. All privileged routes are blocked except MFA status, enrollment, confirmation, and logout.
- TOTP uses 6 digits, a 30-second period, HMAC-SHA1, and a narrow ±1 time-step tolerance for clock drift.
- Five failed attempts invalidate the challenge.
- Enrollment generates one-time recovery codes. They are shown once; each code can be used once and is stored only as a hash.
- Both TOTP secrets and recovery codes are protected at rest; TOTP secrets are AES-GCM encrypted with a dedicated key.

## Preview configuration

Add `ADMIN_MFA_ENCRYPTION_KEY` as a Cloudflare Worker Secret in the Preview environment. Generate at least 32 random bytes using a trusted local password manager or cryptographic generator. Never commit or paste this value into chat. Back it up in the organization's approved secrets vault; losing it makes existing encrypted TOTP secrets unrecoverable.

Apply migration `0016_admin_totp_mfa.sql` to the isolated Preview D1 before deploying this version. The migration adds MFA secret fields, challenge storage, and one-time recovery-code storage.

## Enrollment

1. Log in as a system administrator or HR manager.
2. The system blocks privileged operations and opens the MFA setup screen.
3. Press “إنشاء مفتاح المصادقة”.
4. Add the secret to an authenticator app manually, or use the otpauth URL in a compatible authenticator.
5. Save the ten one-time recovery codes in a secure password manager. Confirm the save checkbox.
6. Enter the current 6-digit authenticator code and activate MFA.
7. Log out and verify that the next login requires both password and TOTP.

## Recovery

If the authenticator is unavailable, use one unused recovery code. Each code is consumed atomically and can only be used once. If all recovery codes are lost, follow the institution's documented identity-verified account recovery procedure; do not disable MFA by editing database records directly.

## Operational cautions

- Keep `ADMIN_MFA_ENCRYPTION_KEY` stable and backed up. Rotate it only with a dedicated encrypted-secret rewrap procedure.
- Do not remove the MFA encryption key while any enrolled account exists.
- Do not enable MFA on Production until migration, enrollment, login, recovery-code consumption, and account recovery have passed in Preview and been approved by the system owner.
- The current Preview has not yet been given this secret, and migration 0016 has not yet been applied.
