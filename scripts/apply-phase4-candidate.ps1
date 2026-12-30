# Apply migrations 0001-0011 to a newly created, isolated Cloudflare D1 candidate.
# Requires Node.js/npm and an authenticated Wrangler session.
# Restricted to the verified Phase 4 candidate; never use with Production or shared Staging.
[CmdletBinding()]
param(
    [string]$DatabaseName = "babylon-health-id-phase4-test",
    [string]$DatabaseId = "3e362eb2-c21f-409d-9e01-e269bc40db8f"
)

$ErrorActionPreference = "Stop"
$ExpectedName = "babylon-health-id-phase4-test"
$ExpectedId = "3e362eb2-c21f-409d-9e01-e269bc40db8f"
$MigrationCount = 11

if ($DatabaseName -ne $ExpectedName -or $DatabaseId -ne $ExpectedId) {
    throw "Safety stop: this script is restricted to the verified Phase 4 candidate database."
}
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "Node.js and npm are required. Install the current Node.js LTS release, then reopen PowerShell."
}
if (-not (Test-Path "migrations/0001_initial.sql") -or -not (Test-Path "migrations/0011_org_hierarchy_integrity.sql")) {
    throw "Run this script from the repository root on the release branch containing migrations 0001-0011."
}

$configPath = Join-Path (Get-Location) ".wrangler.phase4-candidate.toml"
$migrationsPath = Join-Path (Get-Location) ".phase4-candidate-migrations"
$createdConfig = $false
$createdMigrations = $false

try {
    if ((Test-Path $configPath) -or (Test-Path $migrationsPath)) {
        throw "Temporary migration files already exist. Inspect and remove them manually before retrying."
    }

    $migrationFiles = @(Get-ChildItem "migrations" -Filter "*.sql" | Sort-Object Name)
    if ($migrationFiles.Count -ne $MigrationCount) {
        throw "Expected exactly $MigrationCount SQL migrations; found $($migrationFiles.Count). Refusing to continue."
    }
    if ($migrationFiles[0].Name -ne "0001_initial.sql" -or $migrationFiles[-1].Name -ne "0011_org_hierarchy_integrity.sql") {
        throw "Migration sequence does not match the verified 0001-0011 candidate."
    }

    New-Item -ItemType Directory -Path $migrationsPath | Out-Null
    $createdMigrations = $true
    foreach ($migration in $migrationFiles) {
        Copy-Item $migration.FullName $migrationsPath
    }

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
    if ($beforeText -notmatch '"table_count"\s*:\s*0') {
        throw "Target database is not confirmed empty. Refusing to apply initial migrations."
    }

    Write-Host "Applying all $MigrationCount migrations in numeric order..." -ForegroundColor Cyan
    & npx wrangler d1 migrations apply $DatabaseName --remote --config $configPath
    if ($LASTEXITCODE -ne 0) {
        throw "Migration command failed. Inspect D1 migration history before retrying; do not rerun blindly."
    }

    Write-Host "Verifying Phase 2 and Phase 4 schema..." -ForegroundColor Cyan
    $verifySql = @"
SELECT
 (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('users','sessions','org_units','employees','badge_designs','badge_requests','settings','audit_logs','verification_tokens','login_attempts','badge_push_subscriptions','badge_push_logs','user_permissions','import_batches','import_batch_rows','employee_unit_history')) AS table_count,
 (SELECT COUNT(*) FROM d1_migrations WHERE name IN ('0001_initial.sql','0002_badge_identity_phone.sql','0003_badge_condition.sql','0004_push_subscriptions.sql','0005_fcm_registration_tokens.sql','0006_badge_replacement_workflow.sql','0007_replacement_approval_semantics.sql','0008_badge_integrity_guards.sql','0009_user_permissions.sql','0010_phase_two_employee_data.sql','0011_org_hierarchy_integrity.sql')) AS migration_count,
 (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('trg_badge_request_no_existing_active_badge','trg_badge_approval_no_duplicate_active_badge','trg_import_batch_rows_preparing','trg_org_units_insert_parent','trg_org_units_update_parent','trg_employee_active_org_insert','trg_employee_active_org_update')) AS integrity_trigger_count;
"@
    $verification = & npx wrangler d1 execute $DatabaseName --remote --config $configPath --command $verifySql --json
    if ($LASTEXITCODE -ne 0) { throw "Post-migration verification query failed. Do not proceed to deployment." }
    $verificationText = ($verification | Out-String)
    if ($verificationText -notmatch '"table_count"\s*:\s*16' -or
        $verificationText -notmatch '"migration_count"\s*:\s*11' -or
        $verificationText -notmatch '"integrity_trigger_count"\s*:\s*7') {
        throw "Schema verification failed. Inspect output and migration history; do not retry blindly."
    }

    Write-Host "Verified: 16 application tables, 11 migrations, and 7 integrity triggers." -ForegroundColor Green
    Write-Host "Schema verification only; this script does not deploy the Worker or configure secrets/FCM."
}
finally {
    if ($createdConfig -and (Test-Path $configPath)) { Remove-Item $configPath -Force }
    if ($createdMigrations -and (Test-Path $migrationsPath)) { Remove-Item $migrationsPath -Recurse -Force }
}
