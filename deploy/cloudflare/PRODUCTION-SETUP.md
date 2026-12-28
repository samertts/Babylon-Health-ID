# Cloudflare deployment – operational migration

## Current deployed scope
The existing Worker deployment is only a static information page plus a health endpoint. It is not approved for employee data.

## Required Cloudflare resources (create in the same Cloudflare account)
1. D1 database: `babylon-health-id-db`.
2. R2 bucket: `babylon-health-id-private` (keep it private; do not enable public bucket access).
3. Worker bindings:
   - D1 binding name: `DB`, database: `babylon-health-id-db`.
   - R2 binding name: `PRIVATE_FILES`, bucket: `babylon-health-id-private`.
4. Worker secrets:
   - `BOOTSTRAP_SECRET`: a new random value used once to create the first system administrator.
   - `NATIONAL_ID_PEPPER`: an independent random value used to HMAC national-ID values before database storage.
   Never put either secret in GitHub, source files, browser code, or chat.

## Database migration
Run `migrations/0001_initial.sql` against the D1 database using Cloudflare D1 Console or Wrangler:
`npx wrangler d1 execute babylon-health-id-db --remote --file=migrations/0001_initial.sql`

## Binding configuration
After creating the database and bucket, add their actual database_id and bucket_name to wrangler.toml. Do not use placeholder IDs. Then deploy again.

## Data model
- system_admin and hr_manager accounts are separate; HR can only manage the employee roster.
- Employees are stored with a normalized name and HMAC of national ID, not the raw national ID.
- Badge requests require a matched employee record and remain pending until a system administrator approves them.
- Portraits and approved artwork belong in a private R2 bucket; never make employee images public.
- Audit logs record administrative changes.

## Production blockers
The D1/R2 resources, bindings, secrets, authentication/API implementation, browser-side OCR, request upload and approval UI, operational tests, backup/restore, retention policy, and directorate security approval are not yet complete. Do not upload real staff files or issue real badges until all blockers are closed.
