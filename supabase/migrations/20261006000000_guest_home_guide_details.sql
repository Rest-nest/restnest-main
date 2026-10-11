-- Additive guide fields; no public property record or existing content is changed.
alter table public.guest_property_guides
  add column home_name text not null default '',
  add column city text not null default '',
  add column area_label text not null default '',
  add column sleeps integer check (sleeps between 1 and 1000),
  add column check_in_time time,
  add column check_out_time time,
  add column parking text not null default '',
  add column sections jsonb not null default '[]'::jsonb
    check (jsonb_typeof(sections) = 'array' and jsonb_array_length(sections) <= 20);

-- Require explicit staff membership for guide content, including Wi-Fi secrets.
drop policy "Dashboard staff manage guide areas" on public.guest_guide_areas;
drop policy "Dashboard staff manage guide recommendations" on public.guest_guide_recommendations;
drop policy "Dashboard staff manage property guides" on public.guest_property_guides;
create policy guest_home_staff_areas on public.guest_guide_areas for all to authenticated
using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')))
with check (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy guest_home_staff_recommendations on public.guest_guide_recommendations for all to authenticated
using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')))
with check (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy guest_home_staff_guides on public.guest_property_guides for all to authenticated
using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')))
with check (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
