$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$localRoot = Join-Path $repoRoot '.local\guest-portal-supabase'
$nextRoot = Join-Path $repoRoot 'restnest-nextjs'

if (-not (Test-Path -LiteralPath (Join-Path $localRoot 'supabase\config.toml'))) {
  throw 'Local Supabase is not prepared. Run scripts/setup-guest-portal-local.ps1 first.'
}

Push-Location -LiteralPath $localRoot
try {
  $statusLines = & npx supabase@2.121.0 status -o env
  if ($LASTEXITCODE -ne 0) { throw 'Local Supabase is not running.' }
} finally {
  Pop-Location
}

$localValues = @{}
foreach ($line in $statusLines) {
  if ($line -match '^([A-Z0-9_]+)="?(.*?)"?$') {
    $localValues[$Matches[1]] = $Matches[2]
  }
}

foreach ($required in @('API_URL', 'ANON_KEY', 'SERVICE_ROLE_KEY')) {
  if (-not $localValues[$required]) { throw "Local Supabase did not return $required." }
}

# Process variables take precedence over restnest-nextjs/.env. This guarantees
# that Guest Portal server data targets the local stack. Keep the public
# Supabase variables from .env so property and checkout pages use website data.
$env:GUEST_SUPABASE_URL = $localValues.API_URL
$env:GUEST_GUIDE_SUPABASE_URL = $localValues.API_URL
$env:SUPABASE_SERVICE_ROLE_KEY = $localValues.SERVICE_ROLE_KEY
$env:GUEST_GUIDE_SUPABASE_SERVICE_ROLE_KEY = $localValues.SERVICE_ROLE_KEY
$env:GUEST_PORTAL_ORIGIN = 'http://localhost:3000'
$env:GUEST_PORTAL_OTP_SECRET = 'restnest-local-guest-otp-secret-2026'
$env:GUEST_REWARDS_SYNC_SECRET = 'restnest-local-rewards-sync-secret-2026'
$env:GUEST_HOSTAWAY_SYNC_SECRET = 'restnest-local-hostaway-sync-secret-2026'
$env:CHECKOUT_MODE = 'staging'
$env:CHECKOUT_STAGING_WRITE_ENABLED = 'true'
$env:CHECKOUT_ORIGIN = 'http://localhost:3000'
$env:GUEST_PORTAL_STAGING_BOOKINGS = 'true'
$env:HOSTAWAY_RESERVATION_WRITES_ENABLED = 'false'

$env:GUEST_PORTAL_GUIDES_ENABLED = 'true'
$env:NEXT_PUBLIC_GUEST_GUIDES_ENABLED = 'true'
$env:GUEST_PORTAL_DOOR_CODES_ENABLED = 'true'
$env:NEXT_PUBLIC_GUEST_DOOR_CODES_ENABLED = 'true'
$env:GUEST_PORTAL_PAYMENTS_ENABLED = 'true'
$env:NEXT_PUBLIC_GUEST_PAYMENTS_ENABLED = 'true'
$env:GUEST_PORTAL_HISTORY_ENABLED = 'true'
$env:NEXT_PUBLIC_GUEST_HISTORY_ENABLED = 'true'
$env:GUEST_PORTAL_SERVICES_ENABLED = 'true'
$env:NEXT_PUBLIC_GUEST_SERVICES_ENABLED = 'true'
$env:GUEST_PORTAL_SUPPORT_ENABLED = 'true'
$env:NEXT_PUBLIC_GUEST_SUPPORT_ENABLED = 'true'
$env:GUEST_PORTAL_SETTINGS_ENABLED = 'true'
$env:GUEST_PORTAL_HOME_DETAILS_ENABLED = 'true'

Write-Host 'Starting Guest Portal with local Supabase only...' -ForegroundColor Green
Write-Host "Supabase: $($localValues.API_URL)"
Write-Host 'Guest Portal: http://localhost:3000/guest'
Set-Location -LiteralPath $nextRoot
npm run dev
