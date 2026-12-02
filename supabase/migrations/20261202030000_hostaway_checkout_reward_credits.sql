alter table public.hostaway_checkout_handoffs
  add column reward_account_id uuid references public.guest_accounts(id),
  add column reward_points bigint not null default 0 check (reward_points >= 0 and reward_points % 100 = 0),
  add column reward_state text check (reward_state in ('held', 'redeemed', 'released'));

create function public.claim_hostaway_transfer_credit(
  p_fingerprint text, p_attempt_id uuid, p_listing_id bigint, p_total_cents bigint,
  p_due_cents bigint, p_balance_date date, p_transfer_email text,
  p_guest_email text, p_points bigint
) returns void language plpgsql security definer set search_path = '' as $$
declare
  account uuid;
begin
  if p_points is null or p_points <= 0 or p_points % 100 <> 0
    or p_total_cents <= 0 or p_due_cents <= 0 or p_due_cents > p_total_cents then
    raise exception 'Invalid rewards credit' using errcode = '22023';
  end if;
  select id into account from public.guest_accounts where email = p_guest_email;
  if not found then raise exception 'Rewards account is unavailable' using errcode = '22023'; end if;
  insert into public.hostaway_checkout_handoffs (
    fingerprint, attempt_id, listing_id, total_cents, payment_expected_cents, balance_due_date,
    payment_method, transfer_email, reward_account_id, reward_points, reward_state
  ) values (
    p_fingerprint, p_attempt_id, p_listing_id, p_total_cents, p_due_cents, p_balance_date,
    'etransfer', p_transfer_email, account, p_points, 'held'
  );
  update public.guest_reward_wallets set balance = balance - p_points, reserved = reserved + p_points
    where account_id = account and balance >= p_points;
  if not found then raise exception 'Insufficient points' using errcode = '22023'; end if;
end;
$$;

create function public.settle_hostaway_transfer_credit(p_reservation_id bigint, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  checkout public.hostaway_checkout_handoffs%rowtype;
begin
  if p_outcome is null or p_outcome not in ('redeemed', 'released') then
    raise exception 'Invalid credit outcome' using errcode = '22023';
  end if;
  select * into checkout from public.hostaway_checkout_handoffs
    where reservation_id = p_reservation_id and reward_state = 'held' and submitted_at is not null for update;
  if not found then return; end if;

  update public.guest_reward_wallets set reserved = reserved - checkout.reward_points,
    balance = balance + case when p_outcome = 'released' then checkout.reward_points else 0 end
    where account_id = checkout.reward_account_id and reserved >= checkout.reward_points;
  if not found then raise exception 'Rewards hold is unavailable'; end if;

  if p_outcome = 'redeemed' then
    insert into public.guest_reward_entries(account_id, source_key, points, kind, description, reservation_id)
    values (checkout.reward_account_id, 'live-etransfer:' || checkout.attempt_id::text, -checkout.reward_points,
      'redeem', 'RestNest checkout credit', p_reservation_id::text);
  end if;
  update public.hostaway_checkout_handoffs set reward_state = p_outcome where attempt_id = checkout.attempt_id;
end;
$$;

revoke all on function public.claim_hostaway_transfer_credit(text, uuid, bigint, bigint, bigint, date, text, text, bigint) from public, anon, authenticated;
grant execute on function public.claim_hostaway_transfer_credit(text, uuid, bigint, bigint, bigint, date, text, text, bigint) to service_role;
revoke all on function public.settle_hostaway_transfer_credit(bigint, text) from public, anon, authenticated;
grant execute on function public.settle_hostaway_transfer_credit(bigint, text) to service_role;
