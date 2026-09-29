-- User management from the dashboard (Users & Permissions page).
-- All three functions are security definer and refuse to run unless the
-- caller is a super admin (public.is_full_admin from the roles migration).
-- Requires: 20260712000000_create_admin_user_roles.sql

create extension if not exists pgcrypto;

-- ── Create a login ──────────────────────────────────────────────────────────
create or replace function public.admin_create_user(
  p_email text,
  p_password text,
  p_role text default 'admin'
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_user_id uuid;
begin
  if not public.is_full_admin() then
    raise exception 'Only super admins can create users';
  end if;
  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Invalid email address';
  end if;
  if p_password is null or length(p_password) < 8 then
    raise exception 'Password must be at least 8 characters';
  end if;
  if p_role not in ('super_admin', 'admin') then
    raise exception 'Invalid role';
  end if;
  if exists (select 1 from auth.users where lower(email) = lower(p_email)) then
    raise exception 'A user with this email already exists';
  end if;

  v_user_id := gen_random_uuid();

  -- The token columns must be empty strings, not NULL — GoTrue fails to read
  -- the row otherwise ("Database error querying schema" on login).
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at,
    confirmation_token, recovery_token,
    email_change, email_change_token_new, email_change_token_current,
    phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
    lower(p_email), extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
    now(), now(),
    '', '', '', '', '', '', '', ''
  );

  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_user_id, v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', lower(p_email), 'email_verified', true),
    'email', now(), now(), now()
  );

  insert into public.admin_user_roles (user_id, email, role)
  values (v_user_id, lower(p_email), p_role)
  on conflict (user_id) do update
    set role = excluded.role, email = excluded.email, updated_at = now();

  return v_user_id;
end;
$$;

-- ── Edit a login (email and/or password; pass null to leave unchanged) ──────
create or replace function public.admin_update_user(
  p_user_id uuid,
  p_email text default null,
  p_password text default null
)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  if not public.is_full_admin() then
    raise exception 'Only super admins can edit users';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'User not found';
  end if;

  if p_email is not null then
    if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Invalid email address';
    end if;
    if exists (select 1 from auth.users where lower(email) = lower(p_email) and id <> p_user_id) then
      raise exception 'A user with this email already exists';
    end if;
    update auth.users set email = lower(p_email), updated_at = now() where id = p_user_id;
    update auth.identities
      set identity_data = identity_data || jsonb_build_object('email', lower(p_email)),
          updated_at = now()
      where user_id = p_user_id and provider = 'email';
    update public.admin_user_roles set email = lower(p_email), updated_at = now() where user_id = p_user_id;
  end if;

  if p_password is not null then
    if length(p_password) < 8 then
      raise exception 'Password must be at least 8 characters';
    end if;
    update auth.users
      set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
          updated_at = now()
      where id = p_user_id;
  end if;
end;
$$;

-- ── Delete a login ──────────────────────────────────────────────────────────
create or replace function public.admin_delete_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_full_admin() then
    raise exception 'Only super admins can delete users';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account';
  end if;
  -- Cascades to auth.identities, auth.sessions, and admin_user_roles.
  delete from auth.users where id = p_user_id;
end;
$$;

revoke execute on function public.admin_create_user(text, text, text) from anon;
revoke execute on function public.admin_update_user(uuid, text, text) from anon;
revoke execute on function public.admin_delete_user(uuid) from anon;
