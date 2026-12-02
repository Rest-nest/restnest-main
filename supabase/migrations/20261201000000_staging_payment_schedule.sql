create or replace function public.start_staging_etransfer(target_id text, checkout_owner text, verified_email text, reward_points bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  checkout public.staging_checkout_attempts%rowtype;
  payload jsonb;
  eligible_cents bigint;
  payable_cents bigint;
  first_payment_cents bigint;
  reward_account uuid;

begin
  select * into checkout from public.staging_checkout_attempts
    where id = target_id and owner_hash = checkout_owner for update;
  if not found then raise exception 'Checkout not found' using errcode = 'P0002'; end if;
  if checkout.attempt->>'paymentProvider' = 'etransfer' then return checkout.attempt; end if;
  if checkout.state <> 'quoted' or checkout.stripe_payment_intent_id is not null or checkout.expires_at <= now() then
    raise exception 'Start with a fresh quote before choosing e-transfer' using errcode = '22023';
  end if;
  if reward_points is null or reward_points < 0 or reward_points % 100 <> 0 then
    raise exception 'Enter points in multiples of 100' using errcode = '22023';
  end if;
  payload := checkout.attempt || '{"paymentProvider":"etransfer","state":"pending"}'::jsonb;
  payable_cents := (payload->'quote'->>'totalCents')::bigint;
  if reward_points > 0 then
    if verified_email is distinct from checkout.guest_email then
      raise exception 'Sign in with the email used for this booking' using errcode = '42501';
    end if;
    select coalesce(sum((component->>'cents')::bigint), 0) into eligible_cents
      from jsonb_array_elements(payload->'quote'->'components') component
      where component->>'kind' in ('accommodation', 'discount');
    if reward_points > eligible_cents / 10 or reward_points >= payable_cents then
      raise exception 'Points exceed the accommodation credit limit' using errcode = '22023';
    end if;
    select id into reward_account from public.guest_accounts where email = verified_email;
    if not found then raise exception 'Rewards account is unavailable' using errcode = '42501'; end if;
    update public.guest_reward_wallets as wallet
      set balance = wallet.balance - reward_points, reserved = wallet.reserved + reward_points
      where wallet.account_id = reward_account and wallet.balance >= reward_points;
    if not found then raise exception 'Insufficient points' using errcode = '22023'; end if;
    payable_cents := payable_cents - reward_points;
    payload := jsonb_set(payload, '{quote,totalCents}', to_jsonb(payable_cents));
    payload := jsonb_set(payload, '{quote,components}', (payload->'quote'->'components') ||
      jsonb_build_array(jsonb_build_object('kind', 'discount', 'title', 'RestNest Rewards credit',
        'name', 'rewardsCredit', 'cents', -reward_points)));
    payload := payload || jsonb_build_object('rewardAccount', reward_account, 'rewardPoints', reward_points);
  end if;

  first_payment_cents := case when payload->'quote'->>'balanceDueDate' is not null
    then (payable_cents + 1) / 2 else payable_cents end;
  update public.bookings set payment_method = 'etransfer', total_price = payable_cents::numeric / 100,
    deposit_amount = first_payment_cents::numeric / 100,
    base_price = case when reward_points > 0 then (eligible_cents - reward_points)::numeric / 100 else base_price end
    where id = checkout.booking_id and platform = 'restnest_staging'
      and status = 'tentative' and payment_status = 'pending' and payment_method is null;
  if not found then raise exception 'Booking is no longer eligible for e-transfer' using errcode = '22023'; end if;
  update public.staging_checkout_attempts set state = 'pending', attempt = payload, updated_at = now()
    where id = checkout.id;
  return payload;
end;
$$;
revoke all on function public.start_staging_etransfer(text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.start_staging_etransfer(text, text, text, bigint) to service_role;

create or replace function public.resolve_staging_etransfer(target_booking uuid, resolution text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  checkout public.staging_checkout_attempts%rowtype;
  paid boolean;
  next_state text;
  payable_cents bigint;
  first_payment_cents bigint;
  reward_account uuid;
  reward_points bigint;
begin
  if not exists(select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if resolution is null or resolution not in ('received', 'cancelled') then
    raise exception 'Invalid resolution' using errcode = '22023';
  end if;
  paid := resolution = 'received';
  next_state := case when paid then 'paid' else 'failed' end;
  select * into checkout from public.staging_checkout_attempts
    where booking_id = target_booking and attempt->>'paymentProvider' = 'etransfer' for update;
  if not found then raise exception 'E-transfer not found' using errcode = 'P0002'; end if;
  if checkout.state = next_state then return; end if;
  if checkout.state <> 'pending' then raise exception 'E-transfer is already closed' using errcode = '22023'; end if;
  payable_cents := (checkout.attempt->'quote'->>'totalCents')::bigint;
  first_payment_cents := case when checkout.attempt->'quote'->>'balanceDueDate' is not null
    then (payable_cents + 1) / 2 else payable_cents end;
  update public.bookings set
    status = case when paid then 'confirmed' else 'cancelled' end,
    is_cancelled = not paid,
    payment_status = case when not paid then 'pending' when first_payment_cents < payable_cents then 'partial' else 'paid' end,
    payment_date = case when paid then now() else null end,
    deposit_amount = case when paid then first_payment_cents::numeric / 100 else 0 end,
    deposit_paid = paid,
    special_requests = case when paid then 'Staging e-transfer marked received by an admin.' else 'Staging e-transfer cancelled by an admin.' end
    where id = target_booking and platform = 'restnest_staging' and status = 'tentative'
      and payment_method = 'etransfer' and payment_status = 'pending'
      and total_price * 100 = (checkout.attempt->'quote'->>'totalCents')::numeric;
  if not found then raise exception 'Booking payment details changed' using errcode = '22023'; end if;
  if checkout.attempt ? 'rewardPoints' then
    reward_account := (checkout.attempt->>'rewardAccount')::uuid;
    reward_points := (checkout.attempt->>'rewardPoints')::bigint;
    update public.guest_reward_wallets as wallet
      set reserved = wallet.reserved - reward_points,
          balance = wallet.balance + case when paid then 0 else reward_points end
      where wallet.account_id = reward_account and wallet.reserved >= reward_points;
    if not found then raise exception 'Rewards hold is unavailable'; end if;
    if paid then
      insert into public.guest_reward_entries(account_id, source_key, points, kind, description, reservation_id)
      values(reward_account, 'staging-etransfer:' || checkout.id, -reward_points, 'redeem',
        'Staging checkout credit', checkout.reservation_number);
    end if;
  end if;
  if paid then
    perform public.link_verified_guest_booking(checkout.guest_email, checkout.reservation_number);
  end if;
  update public.staging_checkout_attempts set state = next_state, updated_at = now(),
    attempt = checkout.attempt || jsonb_build_object('state', next_state, 'resolvedBy', auth.uid(),
      'resolvedAt', now(), 'message', case when paid then null else 'The staging e-transfer was cancelled.' end)
    where id = checkout.id;
end;
$$;
revoke all on function public.resolve_staging_etransfer(uuid, text) from public, anon;
grant execute on function public.resolve_staging_etransfer(uuid, text) to authenticated;
