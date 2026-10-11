-- Additive migration. Apply only to isolated staging after staff-role setup.
create table public.guest_portal_settings (
  id smallint primary key check (id = 1),
  address_hours integer check (address_hours between 0 and 720),
  guide_hours integer check (guide_hours between 0 and 720),
  door_hours integer not null default 24 check (door_hours between 0 and 168),
  checkout_hours integer not null default 0 check (checkout_hours between 0 and 24),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into public.guest_portal_settings(id) values (1);

create table public.guest_portal_settings_audit (
  id bigint generated always as identity primary key,
  changed_at timestamptz not null default now(),
  changed_by uuid,
  previous_values jsonb not null,
  new_values jsonb not null
);
alter table public.guest_portal_settings enable row level security;
alter table public.guest_portal_settings_audit enable row level security;
revoke all on public.guest_portal_settings, public.guest_portal_settings_audit from anon, authenticated;
grant select on public.guest_portal_settings, public.guest_portal_settings_audit to authenticated;
grant update(address_hours, guide_hours, door_hours, checkout_hours) on public.guest_portal_settings to authenticated;
grant select on public.guest_portal_settings to service_role;
create policy guest_settings_staff_read on public.guest_portal_settings for select to authenticated
using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy guest_settings_staff_update on public.guest_portal_settings for update to authenticated
using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')))
with check (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy guest_settings_audit_staff_read on public.guest_portal_settings_audit for select to authenticated
using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));

create function public.audit_guest_portal_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  insert into public.guest_portal_settings_audit(changed_by,previous_values,new_values)
  values (auth.uid(),to_jsonb(old),to_jsonb(new));
  return new;
end;
$$;
revoke all on function public.audit_guest_portal_settings() from public;
create trigger guest_settings_audit before update on public.guest_portal_settings
for each row execute function public.audit_guest_portal_settings();
