# Apply migrations 0001-0004 to a newly created, isolated Cloudflare D1 candidate.
# Requires Node.js/npm and an authenticated Wrangler session (npx wrangler login).
# Never use this script with Production or the existing shared Staging database.
[CmdletBinding()]
param(
    [string]$DatabaseName = "babylon-health-id-phase4-test",
    [string]$DatabaseId = "3e362eb2-c21f-409d-9e01-e269bc40db8f"
)

$ErrorActionPreference = "Stop"
$ExpectedName = "babylon-health-id-phase4-test"
$ExpectedId = "3e362eb2-c21f-409d-9e01-e269bc40db8f"

if ($DatabaseName -ne $ExpectedName -or $DatabaseId -ne $ExpectedId) {
    throw "Safety stop: this script is restricted to the verified Phase 4 candidate database."
}
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "Node.js and npm are required. Install the current Node.js LTS release, then reopen PowerShell."
}
if (-not (Test-Path "migrations/0001_initial.sql") -or -not (Test-Path "migrations/0004_push_subscriptions.sql")) {
    throw "Run this script from the repository root on the release branch."
}

$configPath = Join-Path (Get-Location) ".wrangler.phase4-candidate.toml"
$migrationsPath = Join-Path (Get-Location) ".phase4-candidate-migrations"
$createdConfig = $false
$createdMigrations = $false

try {
    if ((Test-Path $configPath) -or (Test-Path $migrationsPath)) {
        throw "Temporary Phase 4 files already exist. Inspect and remove them manually before retrying."
    }

    New-Item -ItemType Directory -Path $migrationsPath | Out-Null
    $createdMigrations = $true
    Copy-Item "migrations/0001_initial.sql" $migrationsPath
    Copy-Item "migrations/0002_badge_identity_phone.sql" $migrationsPath
    Copy-Item "migrations/0003_badge_condition.sql" $migrationsPath
    Copy-Item "migrations/0004_push_subscriptions.sql" $migrationsPath

    @"
name = "babylon-health-id-phase4-candidate"
compatibility_date = "2026-12-28"

[[d1_databases]]
binding = "DB"
database_name = "$DatabaseName"
database_id = "$DatabaseId"
migrations_dir = "./.phase4-candidate-migrations"
"@ | Set-Content -Path $configPath -Encoding UTF8
    $createdConfig = $true

    Write-Host "Checking target database before migration..." -ForegroundColor Cyan
    $before = & npx wrangler d1 execute $DatabaseName --remote --config $configPath --command "SELECT COUNT(*) AS table_count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';" --json
    if ($LASTEXITCODE -ne 0) { throw "Could not inspect the remote D1 database. No migration was started." }
    $beforeText = ($before | Out-String)
    if ($beforeText -notmatch '"table_count"\s*:\s*0') { throw "Target database is not confirmed empty. Refusing to apply initial migrations." }

    Write-Host "Applying migrations 0001-0004 in numeric order..." -ForegroundColor Cyan
    & npx wrangler d1 migrations apply $DatabaseName --remote --config $configPath
    if ($LASTEXITCODE -ne 0) { throw "Migration command failed. Inspect D1 migration history before retrying; do not rerun blindly." }

    Write-Host "Verifying required tables, indexes, and migration history..." -ForegroundColor Cyan
    $verifySql = "SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('users','sessions','org_units','employees','badge_designs','badge_requests','settings','audit_logs','verification_tokens','login_attempts','badge_push_subscriptions','badge_push_logs')) AS table_count, (SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name IN ('idx_badge_push_employee_active','idx_badge_push_logs_created')) AS phase4_index_count, (SELECT COUNT(*) FROM d1_migrations WHERE name IN ('0001_initial.sql','0002_badge_identity_phone.sql','0003_badge_condition.sql','0004_push_subscriptions.sql')) AS migration_count;"
    $verification = & npx wrangler d1 execute $DatabaseName --remote --config $configPath --command $verifySql --json
    if ($LASTEXITCODE -ne 0) { throw "Post-migration verification query failed. Do not proceed to Phase 5." }
    $verificationText = ($verification | Out-String)
    if ($verificationText -notmatch '"table_count"\s*:\s*12' -or $verificationText -notmatch '"phase4_index_count"\s*:\s*2' -or $verificationText -notmatch '"migration_count"\s*:\s*4') {
        throw "Schema verification did not meet all expected counts. Inspect the output and migration history; do not retry blindly."
    }

    Write-Host "Verified: 12 application tables, 2 Phase 4 indexes, and 4 recorded migrations." -ForegroundColor Green
    Write-Host "This verifies schema application only; it does not deploy the Worker or configure Firebase/FCM."
}
finally {
    if ($createdConfig -and (Test-Path $configPath)) { Remove-Item $configPath -Force }
    if ($createdMigrations -and (Test-Path $migrationsPath)) { Remove-Item $migrationsPath -Recurse -Force }
}
