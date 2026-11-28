-- Guest guide content is managed by dashboard staff and read by the guest API
-- with the service role. No public or guest database role can read these tables.
create table if not exists public.guest_guide_areas (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.guest_guide_recommendations (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.guest_guide_areas(id) on delete cascade,
  category text not null check (category in ('restaurants', 'activities', 'essentials')),
  title text not null,
  description text not null default '',
  url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists guest_guide_recommendations_area_idx
  on public.guest_guide_recommendations(area_id, category, sort_order);

create table if not exists public.guest_property_guides (
  property_id uuid primary key references public.properties(id) on delete cascade,
  area_id uuid references public.guest_guide_areas(id) on delete set null,
  address text not null default '',
  check_in_instructions text not null default '',
  check_out_instructions text not null default '',
  house_rules text not null default '',
  wifi_name text not null default '',
  wifi_password text not null default '',
  emergency_contact text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists guest_property_guides_area_idx
  on public.guest_property_guides(area_id);

alter table public.guest_guide_areas enable row level security;
alter table public.guest_guide_recommendations enable row level security;
alter table public.guest_property_guides enable row level security;

revoke all on public.guest_guide_areas from anon;
revoke all on public.guest_guide_recommendations from anon;
revoke all on public.guest_property_guides from anon;

-- The existing admin dashboard authenticates staff with Supabase Auth. Guest
-- sessions are separate HTTP-only sessions and never use this database role.
grant select, insert, update, delete on public.guest_guide_areas to authenticated;
grant select, insert, update, delete on public.guest_guide_recommendations to authenticated;
grant select, insert, update, delete on public.guest_property_guides to authenticated;

create policy "Dashboard staff manage guide areas" on public.guest_guide_areas
  for all to authenticated using (true) with check (true);
create policy "Dashboard staff manage guide recommendations" on public.guest_guide_recommendations
  for all to authenticated using (true) with check (true);
create policy "Dashboard staff manage property guides" on public.guest_property_guides
  for all to authenticated using (true) with check (true);
