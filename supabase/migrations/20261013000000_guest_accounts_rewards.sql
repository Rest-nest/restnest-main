-- Apply to the guest portal database. Guests access these records only through
-- the server, after email verification; browser Supabase roles have no access.
create table public.guest_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(trim(email))),
  created_at timestamptz not null default now()
);
create table public.guest_account_bookings (
  account_id uuid not null references public.guest_accounts(id),
  reservation_id text not null,
  verified_at timestamptz not null default now(),
  primary key (account_id, reservation_id)
);
create table public.guest_reward_wallets (
  account_id uuid primary key references public.guest_accounts(id),
  balance bigint not null default 0 check (balance >= 0)
);
create table public.guest_reward_entries (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.guest_accounts(id),
  source_key text not null unique,
  points bigint not null check (points <> 0),
  kind text not null check (kind in ('earn', 'redeem', 'adjustment', 'refund')),
  description text not null,
  created_at timestamptz not null default now()
);
create index guest_reward_entries_account_idx on public.guest_reward_entries(account_id, created_at desc);
alter table public.guest_accounts enable row level security;
alter table public.guest_account_bookings enable row level security;
alter table public.guest_reward_wallets enable row level security;
alter table public.guest_reward_entries enable row level security;
revoke all on public.guest_accounts, public.guest_account_bookings, public.guest_reward_wallets, public.guest_reward_entries from anon, authenticated;
grant all on public.guest_accounts, public.guest_account_bookings, public.guest_reward_wallets, public.guest_reward_entries to service_role;

-- Existing sessions were issued only after successful email verification.
insert into public.guest_accounts(email)
  select distinct lower(trim(email)) from public.guest_login_sessions on conflict do nothing;
insert into public.guest_account_bookings(account_id, reservation_id, verified_at)
  select a.id, s.reservation_id, max(s.created_at)
  from public.guest_login_sessions s join public.guest_accounts a on a.email = lower(trim(s.email))
  group by a.id, s.reservation_id on conflict do nothing;
insert into public.guest_reward_wallets(account_id)
  select id from public.guest_accounts on conflict do nothing;

create function public.link_verified_guest_booking(guest_email text, booking_id text)
returns uuid language plpgsql security definer set search_path = public as $$
declare account uuid;
begin
  if guest_email is null or booking_id is null or trim(booking_id) = '' then
    raise exception 'Invalid booking identity';
  end if;
  insert into guest_accounts(email) values (lower(trim(guest_email)))
    on conflict (email) do update set email = excluded.email returning id into account;
  insert into guest_account_bookings(account_id, reservation_id) values (account, booking_id)
    on conflict (account_id, reservation_id) do update set verified_at = now();
  insert into guest_reward_wallets(account_id) values (account) on conflict do nothing;
  return account;
end;
$$;

-- Only trusted server workflows may post entries. Eligibility and payment
-- integration must be approved before automatically granting/redeeming points.
create function public.post_guest_reward_entry(
  target_account uuid, entry_source text, entry_points bigint, entry_kind text, entry_description text
) returns bigint language plpgsql security definer set search_path = public as $$
declare current_balance bigint; existing guest_reward_entries%rowtype;
begin
  if entry_points is null or entry_points = 0 or entry_source is null or trim(entry_source) = ''
    or entry_description is null or trim(entry_description) = ''
    or entry_kind not in ('earn', 'redeem', 'adjustment', 'refund')
    or (entry_kind = 'earn' and entry_points < 0)
    or (entry_kind = 'redeem' and entry_points > 0) then
    raise exception 'Invalid reward entry';
  end if;
  select balance into current_balance from guest_reward_wallets where account_id = target_account for update;
  if not found then raise exception 'Reward account unavailable'; end if;
  select * into existing from guest_reward_entries where source_key = entry_source;
  if found then
    if existing.account_id <> target_account or existing.points <> entry_points or existing.kind <> entry_kind then
      raise exception 'Reward source conflicts with an existing entry';
    end if;
    return current_balance;
  end if;
  if current_balance + entry_points < 0 then raise exception 'Insufficient points'; end if;
  insert into guest_reward_entries(account_id, source_key, points, kind, description)
    values (target_account, entry_source, entry_points, entry_kind, entry_description);
  update guest_reward_wallets set balance = balance + entry_points where account_id = target_account
    returning balance into current_balance;
  return current_balance;
end;
$$;
revoke all on function public.link_verified_guest_booking(text, text) from public, anon, authenticated;
revoke all on function public.post_guest_reward_entry(uuid, text, bigint, text, text) from public, anon, authenticated;
grant execute on function public.link_verified_guest_booking(text, text) to service_role;
grant execute on function public.post_guest_reward_entry(uuid, text, bigint, text, text) to service_role;
