# Cloudflare resources and first administrator setup

## A. Create the resources
Open Cloudflare Dashboard → Workers & Pages → D1 SQL Database → Create database.
- Database name: `babylon-health-id-db`

Then Workers & Pages → R2 Object Storage → Create bucket.
- Bucket name: `babylon-health-id-private`
- Keep it private. Do not enable public access.

## B. Bind resources to the deployed Worker
Open Workers & Pages → `babylon-health-id` → Settings → Bindings.
Add:
- D1 database binding: Variable name `DB`, select `babylon-health-id-db`.
- R2 bucket binding: Variable name `PRIVATE_FILES`, select `babylon-health-id-private`.
Save and redeploy.

## C. Apply the SQL migration
Open D1 → `babylon-health-id-db` → Console and paste the complete contents of `migrations/0001_initial.sql`, then execute it. Verify that tables `users`, `employees`, `badge_requests`, `sessions`, `audit_logs`, `verification_tokens`, and `login_attempts` exist.

## D. Add Worker secrets
Open Worker → Settings → Variables and Secrets. Add these as encrypted secrets (not plain variables):
- `BOOTSTRAP_SECRET`: a newly generated random secret of at least 32 random bytes.
- `NATIONAL_ID_PEPPER`: a different newly generated random secret of at least 32 random bytes.

Do not reuse account passwords. Do not send these values in chat or commit them to GitHub.

## E. Create the first system administrator
After the D1 binding and migration and secrets are active, run this request from your own trusted computer terminal. Replace placeholders locally; never paste the secret into GitHub or chat:

```bash
curl -X POST "https://babylon-health-id.fetphash.workers.dev/api/setup/bootstrap" \
  -H "Content-Type: application/json" \
  -H "X-Bootstrap-Secret: YOUR_BOOTSTRAP_SECRET" \
  --data '{"username":"your-admin-user","display_name":"System Administrator","password":"USE_A_UNIQUE_PASSWORD_14_CHARS_OR_LONGER"}'
```

Bootstrap works only while the users table is empty. It cannot create a second first administrator.

## F. Verify
- `GET /api/health` should report `database: true` and `privateStorage: true`.
- Log in through the public page.
- System administrator can create an HR manager.
- HR manager can add employees manually or import XLSX/CSV.
- Employee national ID is stored only as HMAC; the raw number is not stored.
- Employee camera OCR runs in the browser; national-ID image is not uploaded.
- Portrait uploads are private in R2 and visible only to system administrators for review.

## Important limitations and release gate
The current code is a functional pilot foundation, not yet production-approved. Before real employee data:
- Add and test CAPTCHA / robust rate limiting, alerting, backup/restore, retention/deletion, and incident response.
- Test Arabic OCR against approved Iraqi ID samples; OCR output is not proof of document authenticity or holder identity.
- Add organization-unit administration and approved badge template/logo management, and print-layout QA.
- Review privacy/legal authority for national-ID processing and obtain Directorate information-security approval.
- Run end-to-end security tests, dependency pinning and operational recovery tests.
Cloudflare free tier has no production SLA; do not promise 99% availability based on a free service.
