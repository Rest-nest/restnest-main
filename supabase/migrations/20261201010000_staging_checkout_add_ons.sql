create or replace function public.reprice_staging_checkout(
  target_id text, checkout_owner text, expected_revision text, next_quote jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  checkout public.staging_checkout_attempts%rowtype;
  payload jsonb;
  next_expiry timestamptz;
  accommodation numeric;
  cleaning numeric;
  tax numeric;
begin
  select * into checkout from public.staging_checkout_attempts
    where id = target_id and owner_hash = checkout_owner for update;
  if not found then raise exception 'Checkout not found' using errcode = 'P0002'; end if;
  if checkout.state <> 'quoted' or checkout.stripe_payment_intent_id is not null
    or checkout.expires_at <= clock_timestamp()
    or checkout.attempt #>> '{quote,revision}' is distinct from expected_revision then
    raise exception 'This quote changed or expired. Refresh your checkout before continuing.' using errcode = '22023';
  end if;

  select coalesce(sum((item->>'cents')::numeric) filter (where item->>'kind' = 'accommodation'), 0) / 100,
    coalesce(sum((item->>'cents')::numeric) filter (where item->>'kind' = 'cleaning'), 0) / 100,
    coalesce(sum((item->>'cents')::numeric) filter (where item->>'kind' = 'tax'), 0) / 100
    into accommodation, cleaning, tax from jsonb_array_elements(next_quote->'components') as item;

  update public.bookings set total_price = (next_quote->>'totalCents')::numeric / 100,
    base_price = accommodation, nightly_rate = accommodation / (next_quote->>'nights')::integer,
    cleaning_fee = cleaning, taxes = tax
    where id = checkout.booking_id and platform = 'restnest_staging'
      and status = 'tentative' and payment_status = 'pending' and payment_method is null;
  if not found then raise exception 'This booking can no longer be changed.' using errcode = '22023'; end if;

  next_expiry := least(clock_timestamp() + interval '15 minutes', checkout.created_at + interval '24 hours');
  payload := checkout.attempt || jsonb_build_object('quote', next_quote,
    'expiresAt', floor(extract(epoch from next_expiry) * 1000)::bigint);
  update public.staging_checkout_attempts set attempt = payload, expires_at = next_expiry, updated_at = now()
    where id = checkout.id;
  return payload;
end;
$$;

create or replace function public.start_staging_etransfer_for_quote(
  target_id text, checkout_owner text, verified_email text, reward_points bigint, expected_revision text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_revision text;
begin
  select attempt #>> '{quote,revision}' into current_revision from public.staging_checkout_attempts
    where id = target_id and owner_hash = checkout_owner for update;
  if not found then raise exception 'Checkout not found' using errcode = 'P0002'; end if;
  if current_revision is distinct from expected_revision then
    raise exception 'Your quote has changed. Review the latest total before continuing.' using errcode = '22023';
  end if;
  return public.start_staging_etransfer(target_id, checkout_owner, verified_email, reward_points);
end;
$$;

revoke all on function public.reprice_staging_checkout(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.start_staging_etransfer_for_quote(text, text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.reprice_staging_checkout(text, text, text, jsonb) to service_role;
grant execute on function public.start_staging_etransfer_for_quote(text, text, text, bigint, text) to service_role;
