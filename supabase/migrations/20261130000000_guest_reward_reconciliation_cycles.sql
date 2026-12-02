-- Apply to the guest portal database, independently of the admin database.
-- Redemption debits must never be counted as reductions in earned stay points.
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
  where account_id = target_account and reservation_id = booking_id
    and kind in ('earn', 'refund');

  delta := target_points - previously_posted;
  if delta = 0 then return current_balance; end if;
  if current_balance + delta < 0 then raise exception 'Reward reversal exceeds available balance'; end if;

  -- Wallet lock + net earned delta make retries idempotent. A fresh entry key
  -- also permits 280 -> 0 -> 280 and is unique across guest accounts.
  source := 'stay:' || target_account::text || ':' || booking_id || ':' || gen_random_uuid()::text;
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
  );

  if found then
    update guest_reward_wallets set balance = balance + delta
    where account_id = target_account returning balance into current_balance;
  end if;
  return current_balance;
end;
$$;

revoke all on function public.reconcile_guest_stay_reward(uuid, text, bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.reconcile_guest_stay_reward(uuid, text, bigint, bigint, text) to service_role;
