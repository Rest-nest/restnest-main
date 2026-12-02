$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$localRoot = Join-Path $repoRoot '.local\guest-portal-supabase'
$adminEmail = 'admin@restnest.local'
$adminPassword = 'RestNestLocal2026!'

Push-Location -LiteralPath $localRoot
try {
  $statusLines = & npx supabase@2.121.0 status -o env
  if ($LASTEXITCODE -ne 0) { throw 'Local Supabase is not running.' }
} finally {
  Pop-Location
}

$localValues = @{}
foreach ($line in $statusLines) {
  if ($line -match '^([A-Z0-9_]+)="?(.*?)"?$') { $localValues[$Matches[1]] = $Matches[2] }
}
if ($localValues.API_URL -ne 'http://127.0.0.1:56321') {
  throw "Refusing to start: expected the local API URL, received '$($localValues.API_URL)'."
}

$adminHeaders = @{
  apikey = $localValues.SERVICE_ROLE_KEY
  Authorization = "Bearer $($localValues.SERVICE_ROLE_KEY)"
  'Content-Type' = 'application/json'
}
$usersResponse = Invoke-RestMethod -Uri "$($localValues.API_URL)/auth/v1/admin/users?per_page=1000" -Headers $adminHeaders
$adminUser = @($usersResponse.users) | Where-Object { $_.email -eq $adminEmail } | Select-Object -First 1
if (-not $adminUser) {
  $body = @{ email = $adminEmail; password = $adminPassword; email_confirm = $true } | ConvertTo-Json -Compress
  $adminUser = Invoke-RestMethod -Method Post -Uri "$($localValues.API_URL)/auth/v1/admin/users" -Headers $adminHeaders -Body $body
}

$roleHeaders = $adminHeaders.Clone()
$roleHeaders.Prefer = 'resolution=merge-duplicates,return=minimal'
$role = @{ user_id = $adminUser.id; email = $adminEmail; role = 'super_admin' } | ConvertTo-Json -Compress
Invoke-RestMethod -Method Post -Uri "$($localValues.API_URL)/rest/v1/admin_user_roles?on_conflict=user_id" -Headers $roleHeaders -Body $role | Out-Null

# These process variables override the repository .env for this Vite process.
$env:VITE_SUPABASE_URL = $localValues.API_URL
$env:VITE_SUPABASE_ANON_KEY = $localValues.ANON_KEY
$env:VITE_ENABLE_GUEST_PORTAL_OPERATIONS = 'true'
$env:VITE_ENABLE_GUEST_GUIDES = 'true'
$env:VITE_ENABLE_GUEST_PORTAL_SETTINGS = 'true'
$env:VITE_ENABLE_GUEST_HOME_DETAILS = 'true'
$env:VITE_ENABLE_INVOICE_PAYMENT_METHOD = 'true'
$env:VITE_PUBLIC_SITE_URL = ''
$env:VITE_REVALIDATE_SECRET = ''

Write-Host 'Starting the dashboard with local Supabase only...' -ForegroundColor Green
Write-Host 'Dashboard: http://localhost:5173'
Write-Host "Local login: $adminEmail"
Write-Host "Local password: $adminPassword"
Set-Location -LiteralPath $repoRoot
npm run dev -- --host 127.0.0.1 --port 5173
