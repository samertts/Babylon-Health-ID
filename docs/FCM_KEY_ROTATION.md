# FCM token encryption key rotation

## Key model

- `v1` uses the existing `PUSH_TOKEN_ENCRYPTION_KEY` secret.
- `v2` uses `PUSH_TOKEN_ENCRYPTION_KEY_V2`.
- `PUSH_TOKEN_ACTIVE_KEY_VERSION` selects the key used for new registrations. It defaults to `v1`.
- Every subscription stores `token_key_version`; migration 0014 marks existing ciphertext as `v1`.
- Both keys are required while v1 ciphertext may still exist. Do not overwrite the v1 secret.

The Worker decrypts using the version stored with each row. When v2 is active, an active v1 row is re-encrypted after successful decryption during a send. The update is conditional on the row still containing the original v1 ciphertext, so a concurrent registration cannot be overwritten.

## Deployment sequence

1. Back up D1 and verify that the backup can be restored to an isolated database.
2. Apply `migrations/0014_versioned_fcm_token_encryption.sql` to the intended environment.
3. Deploy the compatible Worker code while leaving the current v1 secret unchanged and `PUSH_TOKEN_ACTIVE_KEY_VERSION` unset (v1 default).
4. Verify Worker readiness and confirm that existing device registrations still decrypt and send.
5. Generate a new independent secret with at least 32 characters. Store it as `PUSH_TOKEN_ENCRYPTION_KEY_V2`; never place the value in source control, logs, tickets, or this document.
6. Confirm the v2 secret is present in the correct environment, then set `PUSH_TOKEN_ACTIVE_KEY_VERSION=v2`.
7. Verify new registrations carry version v2 and observe gradual conversion of active v1 registrations.
8. Keep v1 configured until a controlled inventory confirms that no row, including inactive subscriptions, still uses v1.

## Verification queries

Run only against the intended database, preferably first against an isolated restored copy:

```sql
SELECT token_key_version, active, COUNT(*) AS subscriptions
FROM badge_push_subscriptions
GROUP BY token_key_version, active
ORDER BY token_key_version, active;

SELECT COUNT(*) AS legacy_v1_rows
FROM badge_push_subscriptions
WHERE token_key_version = 'v1';

SELECT COUNT(*) AS active_v2_rows
FROM badge_push_subscriptions
WHERE token_key_version = 'v2' AND active = 1;
```

A zero count of active v1 rows does not prove v1 can be removed: inactive rows may still require v1 to decrypt if they are reactivated or retained for audit/operational reasons.

## Rollback

- If v2 registration or sending fails, set `PUSH_TOKEN_ACTIVE_KEY_VERSION=v1` while retaining both secrets.
- The Worker continues to decrypt v2 rows using the v2 key, while new registrations return to v1.
- Do not delete or replace either secret during rollback.
- Do not drop `token_key_version` or reverse migration 0014.
- Investigate failed sends and restore from a verified backup only if database integrity is affected.

## Operational boundaries

This implementation performs gradual conversion only for active devices that are processed by a badge push. It does not bulk-reencrypt inactive rows. It does not prove delivery to a physical device; FCM delivery, browser permission, service-worker behavior, and handset notification display require a separate acceptance test.
