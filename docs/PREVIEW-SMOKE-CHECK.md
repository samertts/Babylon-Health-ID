# Preview smoke check (read-only)

Use this script only against the isolated Preview candidate, never against Production.

## Run on Windows PowerShell 5.1

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\preview-smoke.ps1
```

To check another Preview URL:

```powershell
.\scripts\preview-smoke.ps1 -BaseUrl "https://YOUR-PREVIEW-HOST"
```

The script performs only two GET requests:

- `/api/health`
- `/api/setup/status`

It verifies D1 connectivity and schema readiness, private KV binding, the two required secrets, and whether the database is empty and ready for first-admin bootstrap. It does not send credentials, create an account, run migrations, write records, or expose secret values.

Exit codes:

- `0`: all readiness checks passed.
- `2`: one or more readiness checks are blocked.
- Other non-zero: request failure or invalid target.

A passing result is necessary but not sufficient for Stable v1.0.0. Continue with synthetic employee import, employee movement, badge request, approval, QR/print checks, and a tested D1/KV backup restore. Never use real employee records in Preview.
