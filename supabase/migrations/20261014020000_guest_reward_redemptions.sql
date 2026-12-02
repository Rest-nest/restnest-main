alter table public.guest_reward_wallets
  add column if not exists reserved bigint not null default 0 check (reserved >= 0);

create table if not exists public.guest_reward_redemptions (
  id uuid primary key,
  account_id uuid not null references public.guest_accounts(id),
  reservation_id text not null,
  points bigint not null check (points > 0 and points % 100 = 0),
  credit_cents bigint not null check (credit_cents > 0),
  status text not null default 'requested' check (status in ('requested', 'applied', 'cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id),
  resolution_note text
);
create index if not exists guest_reward_redemptions_account_idx
  on public.guest_reward_redemptions(account_id, created_at desc);
create unique index if not exists guest_reward_redemptions_one_open_booking_idx
  on public.guest_reward_redemptions(account_id, reservation_id) where status = 'requested';

alter table public.guest_reward_redemptions enable row level security;
revoke all on public.guest_reward_redemptions from anon, authenticated;
grant all on public.guest_reward_redemptions to service_role;

create or replace function public.request_guest_reward_redemption(
  request_id uuid,
  target_account uuid,
  booking_id text,
  requested_points bigint
) returns uuid language plpgsql security definer set search_path = public as $$
declare available bigint; existing public.guest_reward_redemptions%rowtype;
begin
  if request_id is null or booking_id is null or trim(booking_id) = ''
    or requested_points is null or requested_points <= 0 or requested_points % 100 <> 0 then
    raise exception 'Invalid redemption request';
  end if;
  select * into existing from guest_reward_redemptions where id = request_id;
  if found then
    if existing.account_id <> target_account or existing.reservation_id <> booking_id or existing.points <> requested_points then
      raise exception 'Redemption request conflicts with an existing request';
    end if;
    return existing.id;
  end if;
  if exists(select 1 from guest_reward_redemptions where account_id = target_account and reservation_id = booking_id and status = 'requested') then
    raise exception 'A redemption request is already pending for this booking';
  end if;
  select balance into available from guest_reward_wallets where account_id = target_account for update;
  if not found or available < requested_points then raise exception 'Insufficient points'; end if;
  update guest_reward_wallets set balance = balance - requested_points, reserved = reserved + requested_points
    where account_id = target_account;
  insert into guest_reward_redemptions(id, account_id, reservation_id, points, credit_cents)
    values(request_id, target_account, booking_id, requested_points, requested_points);
  return request_id;
end;
$$;

revoke all on function public.request_guest_reward_redemption(uuid, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.request_guest_reward_redemption(uuid, uuid, text, bigint) to service_role;
