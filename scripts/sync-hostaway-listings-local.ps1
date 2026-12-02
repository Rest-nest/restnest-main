$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$localRoot = Join-Path $repoRoot '.local\guest-portal-supabase'
$nextEnvFile = Join-Path $repoRoot 'restnest-nextjs\.env'

$external = @{}
Get-Content -LiteralPath $nextEnvFile | ForEach-Object {
  if ($_ -match '^([A-Z0-9_]+)=(.*)$') {
    $external[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
  }
}
if (-not $external.HOSTAWAY_CLIENT_ID -or -not $external.HOSTAWAY_CLIENT_SECRET) {
  throw 'Hostaway credentials are missing from restnest-nextjs/.env.'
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
  if ($line -match '^([A-Z0-9_]+)="?(.*?)"?$') { $localValues[$Matches[1]] = $Matches[2] }
}
if ($localValues.API_URL -ne 'http://127.0.0.1:56321') {
  throw "Refusing to sync: expected the local API URL, received '$($localValues.API_URL)'."
}

$token = Invoke-RestMethod -Method Post -Uri 'https://api.hostaway.com/v1/accessTokens' -ContentType 'application/x-www-form-urlencoded' -Body @{
  grant_type = 'client_credentials'
  client_id = $external.HOSTAWAY_CLIENT_ID
  client_secret = $external.HOSTAWAY_CLIENT_SECRET
  scope = 'general'
}
$hostawayHeaders = @{ Authorization = "Bearer $($token.access_token)"; Accept = 'application/json' }
$listingResponse = Invoke-RestMethod -Uri 'https://api.hostaway.com/v1/listings?limit=100' -Headers $hostawayHeaders
$listings = @($listingResponse.result)

$dbHeaders = @{
  apikey = $localValues.SERVICE_ROLE_KEY
  Authorization = "Bearer $($localValues.SERVICE_ROLE_KEY)"
  'Content-Type' = 'application/json'
  Prefer = 'return=representation'
}

function Invoke-LocalRest {
  param([string]$Method, [string]$Path, [object]$Body = $null, [string]$Prefer = 'return=representation')
  $headers = $dbHeaders.Clone()
  $headers.Prefer = $Prefer
  $parameters = @{
    Method = $Method
    Uri = "$($localValues.API_URL)/rest/v1/$Path"
    Headers = $headers
    UseBasicParsing = $true
  }
  if ($Method -ne 'Get' -and $null -ne $Body) {
    $json = $Body | ConvertTo-Json -Depth 8 -Compress
    $parameters['Body'] = [Text.Encoding]::UTF8.GetBytes($json)
  }
  $response = Invoke-WebRequest @parameters
  if (-not $response.Content) { return $null }
  return ConvertFrom-Json -InputObject $response.Content
}

$properties = Invoke-LocalRest -Method Get -Path 'properties?select=id,title,hostaway_listing_id' -Body $null
$areas = Invoke-LocalRest -Method Get -Path 'guest_guide_areas?select=id,name' -Body $null
$existingGuides = Invoke-LocalRest -Method Get -Path 'guest_property_guides?select=property_id,sections' -Body $null
$byTitle = @{}
$byHostawayId = @{}
$areaByName = @{}
$guideByPropertyId = @{}
foreach ($property in $properties) {
  if ($property.title) { $byTitle[$property.title.Trim().ToLowerInvariant()] = $property }
  if ($null -ne $property.hostaway_listing_id) { $byHostawayId[[string]$property.hostaway_listing_id] = $property }
}
foreach ($area in $areas) {
  if ($area.name) { $areaByName[$area.name.Trim().ToLowerInvariant()] = $area }
}
foreach ($guide in $existingGuides) {
  if ($guide.property_id) { $guideByPropertyId[[string]$guide.property_id] = $guide }
}

$created = 0
$updated = 0
$guidesSynced = 0
foreach ($summary in $listings) {
  if (-not $summary.id) { continue }
  $listing = (Invoke-RestMethod -Uri "https://api.hostaway.com/v1/listings/$($summary.id)" -Headers $hostawayHeaders).result
  $title = [string]$listing.name
  if (-not $title) { continue }

  $match = $byHostawayId[[string]$listing.id]
  if (-not $match) { $match = $byTitle[$title.Trim().ToLowerInvariant()] }
  $propertyBody = @{
    title = $title
    location = if ($listing.city) { [string]$listing.city } else { 'Hostaway' }
    city = if ($listing.city) { [string]$listing.city } else { $null }
    state = if ($listing.state) { [string]$listing.state } else { $null }
    country = if ($listing.country) { [string]$listing.country } else { $null }
    street_address = if ($listing.address) { [string]$listing.address } else { $null }
    max_guests = if ($null -ne $listing.personCapacity) { [int]$listing.personCapacity } else { $null }
    bedrooms = if ($null -ne $listing.bedroomsNumber) { [int]$listing.bedroomsNumber } else { $null }
    bathrooms = if ($null -ne $listing.bathroomsNumber) { [int]$listing.bathroomsNumber } else { $null }
    overview_content = if ($listing.description) { [string]$listing.description } else { $null }
    hostaway_connected = $true
    hostaway_listing_id = [int]$listing.id
  }

  if ($match) {
    $savedProperty = Invoke-LocalRest -Method Patch -Path "properties?id=eq.$($match.id)" -Body $propertyBody
    $propertyId = [string]$match.id
    $updated++
  } else {
    $propertyBody.slug = "hostaway-$($listing.id)"
    $propertyBody.status = 'Published'
    $propertyBody.hidden = $true
    $savedProperty = Invoke-LocalRest -Method Post -Path 'properties' -Body $propertyBody
    $propertyId = [string]@($savedProperty)[0].id
    $created++
  }
  if (-not $propertyId) { throw "Local property ID is missing for Hostaway listing $($listing.id)." }

  $areaId = $null
  if ($listing.city) {
    $areaKey = ([string]$listing.city).Trim().ToLowerInvariant()
    $area = $areaByName[$areaKey]
    if (-not $area) {
      $savedArea = Invoke-LocalRest -Method Post -Path 'guest_guide_areas?on_conflict=name' -Body @{ name = [string]$listing.city } -Prefer 'resolution=merge-duplicates,return=representation'
      $area = @($savedArea)[0]
      $areaByName[$areaKey] = $area
    }
    $areaId = $area.id
  }

  $checkInTime = if ($null -ne $listing.checkInTimeStart) { '{0:D2}:00:00' -f [int]$listing.checkInTimeStart } else { $null }
  $checkOutTime = if ($null -ne $listing.checkOutTime) { '{0:D2}:00:00' -f [int]$listing.checkOutTime } else { $null }
  $emergencyContact = (@($listing.contactName, $listing.contactSurName, $listing.contactPhone1) | Where-Object { $_ }) -join ' '
  $guideBody = @{
    property_id = $propertyId
    area_id = $areaId
    home_name = $title
    city = if ($listing.city) { [string]$listing.city } else { '' }
    area_label = if ($listing.state) { [string]$listing.state } else { '' }
    sleeps = if ($null -ne $listing.personCapacity) { [int]$listing.personCapacity } else { $null }
    address = if ($listing.address) { [string]$listing.address } elseif ($listing.publicAddress) { [string]$listing.publicAddress } else { '' }
    check_in_time = $checkInTime
    check_out_time = $checkOutTime
    check_in_instructions = if ($listing.airbnbAccess) { [string]$listing.airbnbAccess } elseif ($listing.specialInstruction) { [string]$listing.specialInstruction } else { '' }
    house_rules = if ($listing.houseRules) { [string]$listing.houseRules } else { '' }
    wifi_name = if ($listing.wifiUsername) { [string]$listing.wifiUsername } else { '' }
    wifi_password = if ($listing.wifiPassword) { [string]$listing.wifiPassword } else { '' }
    emergency_contact = [string]$emergencyContact
    updated_at = (Get-Date).ToUniversalTime().ToString('o')
  }
  $existingGuide = $guideByPropertyId[$propertyId]
  if (-not $existingGuide -or @($existingGuide.sections).Count -eq 0) {
    $sections = @()
    if ($listing.description) {
      $overview = [string]$listing.description
      if ($overview.Length -gt 4000) { $overview = $overview.Substring(0, 4000) }
      $sections += @{ id = 'hostaway-overview'; title = 'About this home'; instructions = $overview }
    }
    if ($listing.houseRules) {
      $rules = [string]$listing.houseRules
      if ($rules.Length -gt 4000) { $rules = $rules.Substring(0, 4000) }
      $sections += @{ id = 'hostaway-house-rules'; title = 'House rules'; instructions = $rules }
    }
    if ($sections.Count -gt 0) { $guideBody.sections = $sections }
  }
  Invoke-LocalRest -Method Post -Path 'guest_property_guides?on_conflict=property_id' -Body $guideBody -Prefer 'resolution=merge-duplicates,return=minimal' | Out-Null
  $guidesSynced++
}

Write-Host "Hostaway listings available: $($listings.Count)" -ForegroundColor Green
Write-Host "Updated existing local properties: $updated"
Write-Host "Created hidden local properties: $created"
Write-Host "Property guides synchronized locally: $guidesSynced"
Write-Host 'Only the local Supabase database was changed.' -ForegroundColor Green
