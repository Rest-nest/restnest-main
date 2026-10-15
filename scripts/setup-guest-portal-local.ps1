$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$localRoot = Join-Path $repoRoot '.local\guest-portal-supabase'
$localSupabase = Join-Path $localRoot 'supabase'
$localMigrations = Join-Path $localSupabase 'migrations'

Set-Location -LiteralPath $repoRoot

Write-Host 'Checking Docker Desktop...'
docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw 'Docker Engine is not available. Start Docker Desktop and run this script again.'
}

Write-Host 'Locating Supabase CLI...'
$supabase = Get-Command supabase -ErrorAction SilentlyContinue
$runner = if ($supabase) {
  @($supabase.Source)
} else {
  @('npx', 'supabase@2.121.0')
}

Write-Host 'Preparing an isolated local Supabase project...'
New-Item -ItemType Directory -Force -Path $localMigrations | Out-Null

$config = Get-Content -LiteralPath (Join-Path $repoRoot 'supabase\config.toml') -Raw
$config = $config -replace 'project_id = "restnest"', 'project_id = "restnest_guest_local"'
$config = $config -replace '(?ms)(\[db\.seed\]\s*#.*?\s*)enabled = true', '${1}enabled = false'
Set-Content -LiteralPath (Join-Path $localSupabase 'config.toml') -Value $config -Encoding utf8

# The earliest repository migrations came from a database where this table and
# helper already existed. Recreate that minimum baseline only in the local copy.
$bootstrap = @'
create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default timezone('utc'::text, now()),
  updated_at timestamptz default timezone('utc'::text, now()),
  title text,
  slug text,
  location text,
  price_per_night integer,
  max_guests integer,
  bedrooms integer,
  bathrooms integer,
  square_footage integer,
  amenities text[],
  overview_content text,
  bedrooms_content text,
  pricing_content text,
  featured_image_url text,
  is_featured boolean,
  status text
);
'@
Set-Content -LiteralPath (Join-Path $localMigrations '00000000000000_local_bootstrap.sql') -Value $bootstrap -Encoding utf8

Get-ChildItem -LiteralPath $localMigrations -File | Where-Object {
  $_.Name -ne '00000000000000_local_bootstrap.sql'
} | Remove-Item -Force

$sourceMigrations = Join-Path $repoRoot 'supabase\migrations'
$shortVersionCounters = @{}
Get-ChildItem -LiteralPath $sourceMigrations -Filter '*.sql' | Sort-Object Name | ForEach-Object {
  # This file shares a migration version with the cloud-export baseline and
  # repeats its amenities policies/indexes. A local follow-up below keeps its
  # seed data and trigger without replaying the duplicate DDL.
  if ($_.Name -ne '20250107000000_create_amenities_table.sql') {
    $destinationName = $_.Name
    if ($_.BaseName -match '^(\d{8})_(.+)$') {
      $day = $Matches[1]
      $suffix = $Matches[2]
      $sequence = if ($shortVersionCounters.ContainsKey($day)) { $shortVersionCounters[$day] } else { 0 }
      $shortVersionCounters[$day] = $sequence + 1
      $destinationName = '{0}{1:D6}_{2}.sql' -f $day, $sequence, $suffix
    }
    if ($_.Name -eq '20250301000001_add_owner_pid_documents_fields.sql') {
      # The owners table is introduced by the later CRM baseline.
      $destinationName = '20260209000002_add_owner_pid_documents_fields.sql'
    }
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $localMigrations $destinationName)
  }
}

$amenitiesSource = Get-Content -LiteralPath (Join-Path $sourceMigrations '20250107000000_create_amenities_table.sql') -Raw
$seedStart = $amenitiesSource.IndexOf('-- Insert default amenities')
if ($seedStart -lt 0) { throw 'Could not locate the amenities seed block.' }
$amenitiesFollowUp = $amenitiesSource.Substring($seedStart)
Set-Content -LiteralPath (Join-Path $localMigrations '20250107000001_seed_amenities.sql') -Value $amenitiesFollowUp -Encoding utf8

Write-Host 'Starting local Supabase on ports 56320-56329 and applying local migration copies...'
Set-Location -LiteralPath $localRoot
if ($runner.Count -eq 1) {
  & $runner[0] start
} else {
  & $runner[0] $runner[1] start
}
if ($LASTEXITCODE -ne 0) { throw 'Local Supabase startup failed.' }

Write-Host ''
Write-Host 'Local Supabase is ready. No RestNest Live environment file was read or modified.' -ForegroundColor Green
Write-Host 'Local API: http://127.0.0.1:56321'
Write-Host 'Local Studio: http://127.0.0.1:56323'
