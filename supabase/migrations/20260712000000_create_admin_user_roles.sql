-- Per-user dashboard authority.
-- 'super_admin' = full access INCLUDING the Accounting section and the Users & Permissions page
-- 'admin'       = full access EXCEPT Accounting and Users & Permissions
-- Users with no row default to 'super_admin' so existing logins are unaffected.

create table if not exists public.admin_user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'super_admin' check (role in ('super_admin', 'admin')),
  updated_at timestamptz not null default now()
);

alter table public.admin_user_roles enable row level security;

-- security definer so RLS policies on admin_user_roles can call it
-- without recursing into themselves.
create or replace function public.is_full_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (select role = 'super_admin' from public.admin_user_roles where user_id = auth.uid()),
    true
  );
$$;

drop policy if exists "read own role or admin reads all" on public.admin_user_roles;
create policy "read own role or admin reads all"
  on public.admin_user_roles for select
  to authenticated
  using (user_id = auth.uid() or public.is_full_admin());

drop policy if exists "admins manage roles" on public.admin_user_roles;
create policy "admins manage roles"
  on public.admin_user_roles for all
  to authenticated
  using (public.is_full_admin())
  with check (public.is_full_admin());

-- Lets the dashboard list every login (email only) so super admins can assign roles.
-- Returns nothing for non-super-admin callers.
create or replace function public.list_admin_users()
returns table (id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz)
language sql
security definer
set search_path = public
stable
as $$
  select u.id, u.email::text, u.created_at, u.last_sign_in_at
  from auth.users u
  where public.is_full_admin()
  order by u.created_at;
$$;

revoke execute on function public.list_admin_users() from anon;
revoke execute on function public.is_full_admin() from anon;

-- Hard enforcement: non-super-admins cannot read or write accounting data at all,
-- even by calling the API directly.
drop policy if exists "Admins only" on public.accounting_owners;
drop policy if exists "Admins only" on public.accounting_houses;
drop policy if exists "Admins only" on public.accounting_bookings;
drop policy if exists "Admins only" on public.accounting_expenses;
drop policy if exists "Admins only" on public.accounting_payouts;
drop policy if exists "Admins only" on public.accounting_invoices;

create policy "Admins only" on public.accounting_owners   as restrictive for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
create policy "Admins only" on public.accounting_houses   as restrictive for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
create policy "Admins only" on public.accounting_bookings as restrictive for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
create policy "Admins only" on public.accounting_expenses as restrictive for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
create policy "Admins only" on public.accounting_payouts  as restrictive for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
create policy "Admins only" on public.accounting_invoices as restrictive for all to authenticated using (public.is_full_admin()) with check (public.is_full_admin());
