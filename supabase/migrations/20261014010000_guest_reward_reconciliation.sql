-- Auditable, idempotent rewards reconciliation. The server calculates eligibility
-- from Hostaway; this function serializes wallet updates and records only the delta.
alter table public.guest_reward_entries
  add column if not exists reservation_id text,
  add column if not exists eligible_amount_cents bigint check (eligible_amount_cents is null or eligible_amount_cents >= 0);

create index if not exists guest_reward_entries_reservation_idx
  on public.guest_reward_entries(account_id, reservation_id, created_at desc);

create or replace function public.reconcile_guest_stay_reward(
  target_account uuid,
  booking_id text,
  target_points bigint,
  eligible_cents bigint,
  entry_description text
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  current_balance bigint;
  previously_posted bigint;
  delta bigint;
  source text;
begin
  if booking_id is null or trim(booking_id) = ''
    or target_points is null or target_points < 0
    or eligible_cents is null or eligible_cents < 0
    or entry_description is null or trim(entry_description) = '' then
    raise exception 'Invalid reward reconciliation';
  end if;

  select balance into current_balance
  from guest_reward_wallets where account_id = target_account for update;
  if not found then raise exception 'Reward account unavailable'; end if;

  select coalesce(sum(points), 0) into previously_posted
  from guest_reward_entries
  where account_id = target_account and reservation_id = booking_id;

  delta := target_points - previously_posted;
  if delta = 0 then return current_balance; end if;
  if current_balance + delta < 0 then raise exception 'Reward reversal exceeds available balance'; end if;

  source := 'stay:' || booking_id || ':target:' || target_points::text;
  insert into guest_reward_entries(
    account_id, source_key, points, kind, description, reservation_id, eligible_amount_cents
  ) values (
    target_account,
    source,
    delta,
    case when delta > 0 then 'earn' else 'refund' end,
    entry_description,
    booking_id,
    eligible_cents
  ) on conflict (source_key) do nothing;

  if found then
    update guest_reward_wallets set balance = balance + delta
    where account_id = target_account returning balance into current_balance;
  end if;
  return current_balance;
end;
$$;

revoke all on function public.reconcile_guest_stay_reward(uuid, text, bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.reconcile_guest_stay_reward(uuid, text, bigint, bigint, text) to service_role;
