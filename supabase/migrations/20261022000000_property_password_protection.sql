create extension if not exists pgcrypto with schema extensions;

alter table public.properties
  add column if not exists is_password_protected boolean not null default false;

create table if not exists public.property_access_passwords (
  property_id uuid primary key references public.properties(id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.property_access_sessions (
  token_hash text primary key,
  property_id uuid not null references public.properties(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.property_access_attempts (
  identifier_hash text primary key,
  attempt_count integer not null default 1,
  window_started_at timestamptz not null default now()
);

create index if not exists property_access_sessions_property_idx
  on public.property_access_sessions(property_id, expires_at);

alter table public.property_access_passwords enable row level security;
alter table public.property_access_sessions enable row level security;
alter table public.property_access_attempts enable row level security;

revoke all on public.property_access_passwords, public.property_access_sessions, public.property_access_attempts from public, anon, authenticated;
grant all on public.property_access_passwords, public.property_access_sessions, public.property_access_attempts to service_role;

create or replace function public.set_property_password(
  target_property_id uuid,
  new_password text,
  enabled boolean
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not exists (select 1 from public.properties where id = target_property_id) then
    raise exception 'Property not found';
  end if;

  if enabled then
    if nullif(btrim(new_password), '') is not null then
      if char_length(new_password) < 8 then
        raise exception 'Password must contain at least 8 characters';
      end if;

      insert into public.property_access_passwords(property_id, password_hash, updated_at, updated_by)
      values (
        target_property_id,
        crypt(new_password, gen_salt('bf', 12)),
        now(),
        auth.uid()
      )
      on conflict (property_id) do update
        set password_hash = excluded.password_hash,
            updated_at = excluded.updated_at,
            updated_by = excluded.updated_by;

      delete from public.property_access_sessions where property_id = target_property_id;
    elsif not exists (
      select 1 from public.property_access_passwords where property_id = target_property_id
    ) then
      raise exception 'A password is required when enabling protection';
    end if;

    update public.properties
      set is_password_protected = true
      where id = target_property_id;
  else
    delete from public.property_access_passwords where property_id = target_property_id;
    delete from public.property_access_sessions where property_id = target_property_id;
    update public.properties
      set is_password_protected = false
      where id = target_property_id;
  end if;
end;
$$;

revoke all on function public.set_property_password(uuid, text, boolean) from public, anon;
grant execute on function public.set_property_password(uuid, text, boolean) to authenticated, service_role;

create or replace function public.verify_property_password(
  property_slug text,
  submitted_password text
)
returns table(property_id uuid, is_valid boolean)
language sql
security definer
set search_path = public, extensions
as $$
  select p.id, passwords.password_hash = crypt(submitted_password, passwords.password_hash)
  from public.properties p
  join public.property_access_passwords passwords on passwords.property_id = p.id
  where p.slug = property_slug
    and p.status = 'Published'
    and p.is_password_protected = true
  limit 1;
$$;

revoke all on function public.verify_property_password(text, text) from public, anon, authenticated;
grant execute on function public.verify_property_password(text, text) to service_role;

create or replace function public.allow_property_access_attempt(
  submitted_identifier_hash text,
  maximum_attempts integer,
  window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_attempts integer;
begin
  insert into public.property_access_attempts(identifier_hash, attempt_count, window_started_at)
  values (submitted_identifier_hash, 1, now())
  on conflict (identifier_hash) do update
    set attempt_count = case
          when property_access_attempts.window_started_at <= now() - make_interval(secs => window_seconds)
            then 1
          else property_access_attempts.attempt_count + 1
        end,
        window_started_at = case
          when property_access_attempts.window_started_at <= now() - make_interval(secs => window_seconds)
            then now()
          else property_access_attempts.window_started_at
        end
  returning attempt_count into current_attempts;

  return current_attempts <= maximum_attempts;
end;
$$;

revoke all on function public.allow_property_access_attempt(text, integer, integer) from public, anon, authenticated;
grant execute on function public.allow_property_access_attempt(text, integer, integer) to service_role;
