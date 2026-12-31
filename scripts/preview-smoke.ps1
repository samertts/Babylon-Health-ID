param(
  [Parameter(Mandatory = $false)]
  [string]$BaseUrl = "https://babylon-health-id-preview.fetphash.workers.dev"
)

$ErrorActionPreference = "Stop"
$BaseUrl = $BaseUrl.TrimEnd("/")

if ($BaseUrl -notmatch "^https://") {
  throw "Refusing to send readiness checks over non-HTTPS."
}

function Get-JsonEndpoint([string]$Path) {
  $uri = "$BaseUrl$Path"
  try {
    return Invoke-RestMethod -Method Get -Uri $uri -TimeoutSec 20
  }
  catch {
    $status = "unknown"
    if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
      $status = [int]$_.Exception.Response.StatusCode
    }
    throw "GET $Path failed (HTTP $status). Check the Preview deployment and Worker logs. No secrets or personal data were sent."
  }
}

Write-Host "Al-Hashimiyah Health Sector ID - read-only Preview smoke check"
Write-Host "Target: $BaseUrl"

$health = Get-JsonEndpoint "/api/health"
$setup = Get-JsonEndpoint "/api/setup/status"

$checks = @(
  @{ Name = "Worker health"; Passed = ($health.status -eq "ok" -and $health.service -eq "babylon-health-id") },
  @{ Name = "D1 reachable"; Passed = ($health.database -eq $true) },
  @{ Name = "D1 schema ready"; Passed = ($health.database_schema_ready -eq $true -and $setup.database_schema_ready -eq $true) },
  @{ Name = "Private KV configured"; Passed = ($health.private_storage -eq $true -and $setup.private_storage_configured -eq $true) },
  @{ Name = "Bootstrap secret configured"; Passed = ($setup.bootstrap_configured -eq $true) },
  @{ Name = "National ID pepper configured"; Passed = ($setup.identity_verification_configured -eq $true) },
  @{ Name = "First admin can be bootstrapped"; Passed = ($setup.bootstrap_available -eq $true) }
)

$failed = 0
foreach ($check in $checks) {
  if ($check.Passed) {
    Write-Host ("[PASS] " + $check.Name) -ForegroundColor Green
  } else {
    Write-Host ("[BLOCKED] " + $check.Name) -ForegroundColor Yellow
    $failed++
  }
}

if ($failed -gt 0) {
  Write-Host "$failed readiness check(s) remain blocked. This script is read-only; it does not create accounts, alter D1, or deploy code." -ForegroundColor Yellow
  exit 2
}

Write-Host "Preview readiness checks passed. This does not replace the synthetic end-to-end or restore tests." -ForegroundColor Green
exit 0
