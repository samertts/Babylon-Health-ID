# Backup, Restore and Recovery Objectives

## Scope
This runbook defines the recovery design for Al-Hashimiyah Health Sector ID. It is not evidence that a backup/restore drill has already passed. No Production backup or restore was performed during the current release-candidate work.

## Recovery layers

### Layer 1 — D1 Time Travel
Cloudflare D1 Time Travel provides point-in-time recovery:
- Workers Free retention: 7 days.
- Workers Paid retention: 30 days.
- Restore is destructive and overwrites the target database in place.
- It is a rapid recovery mechanism, not an independently controlled encrypted export.

Official references:
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/platform/limits/

### Layer 2 — Encrypted logical exports
A separate scheduled workflow should:
1. Export D1 using `wrangler d1 export <database> --remote --output=...`.
2. Encrypt the SQL dump using AES-256-GCM with a random 12-byte nonce and authenticated tag.
3. Write a manifest containing database UUID, export timestamp, schema/migration ledger, ciphertext SHA-256, encryption key version, and tool version.
4. Upload only ciphertext and manifest to a private R2 bucket.
5. Verify the uploaded object's checksum and perform a test decrypt.
6. Never upload plaintext SQL, portraits, national-ID images, or unencrypted employee data to GitHub artifacts.

A tested AES-256-GCM envelope utility is available at `scripts/backup-crypto.mjs`; its test verifies round-trip decryption, wrong-key rejection, and tamper detection. The utility does not export D1 or upload to R2 by itself.

Cloudflare D1 export/import reference:
https://developers.cloudflare.com/d1/best-practices/import-export-data/

The encryption key must be generated and held by the system owner in an approved password manager/secrets vault. It must not be stored in the same bucket as the backup or committed to the repository. The workflow requires a dedicated backup encryption secret and R2 S3 credentials. These credentials have not yet been supplied/configured.

## Initial recovery objectives

| Objective | Target | Measurement status |
|---|---:|---|
| RPO — maximum data loss | ≤ 6 hours | Not measured |
| RTO — restore service | ≤ 4 hours | Not measured |
| Encrypted export frequency | Every 6 hours | Not enabled |
| Retention | 30 daily copies, subject to cost/quota | Not configured |
| Restore drill | Monthly and after schema changes | Not performed |

These are proposed pilot targets, not measured service guarantees. A directorate or national rollout may require tighter targets and a separate off-account copy.

## Restore drill procedure

1. Select a Preview D1 backup and record the export timestamp.
2. Create a separate temporary D1 database; never overwrite Production during a drill.
3. Download the encrypted export from private storage and verify the manifest checksum.
4. Decrypt in an isolated runner using the approved key.
5. Import with `wrangler d1 execute <temporary-db> --remote --file=restored.sql`.
6. Verify table and index inventory, migration ledger, foreign-key checks, row counts, and application health.
7. Run employee/badge invariants and authorization tests using synthetic data only.
8. Measure elapsed time from restore start until all acceptance checks pass.
9. Destroy the temporary database and securely remove plaintext SQL.
10. Record RPO, RTO, operator, tool versions, checksum, and failures in the drill report.

## Production recovery safeguards

- Obtain explicit approval before any Production restore; D1 Time Travel restore overwrites the database in place.
- Prefer restoring into a new database and switching Worker bindings only after integrity checks and a maintenance window.
- Keep the last known-good backup and its key version until the restored service is accepted.
- Reconcile migration ledger and schema before deploying the Worker.
- Do not restore an older backup over newer Production data without a documented data-loss decision.
- R2 in the same Cloudflare account is not an off-site disaster-recovery copy. For institutional resilience, replicate encrypted copies to a separately controlled account/provider when funding and policy allow.

## Current state
- D1 Time Travel is available according to the account's plan; current database storage subsystem/retention must be checked with `wrangler d1 info`.
- No encrypted R2 export workflow or R2 backup bucket is configured.
- No backup encryption key or R2 access credentials are configured.
- No restore drill has been run, so RPO/RTO remain unmeasured.
