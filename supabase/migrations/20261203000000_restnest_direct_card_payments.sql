create table public.restnest_direct_card_payments (
  id uuid primary key,
  booking_key text not null,
  listing_id bigint not null,
  reservation_id bigint,
  email text not null,
  details jsonb,
  amount_cents integer not null check (amount_cents between 50 and 99999999),
  total_cents integer not null check (total_cents >= amount_cents),
  balance_due_date date,
  stripe_intent_id text unique,
  hostaway_charge_id bigint unique,
  phase text not null default 'prepared' check (phase in (
    'prepared', 'capturing', 'captured', 'creating_booking', 'booking_ready',
    'recording_receipt', 'receipt_recorded', 'confirming_booking', 'complete', 'cancelled'
  )),
  created_at timestamptz not null default now(),
  check (details is not null or reservation_id is not null)
);

create unique index restnest_direct_card_active_key
  on public.restnest_direct_card_payments (booking_key) where phase not in ('prepared', 'cancelled');

create table public.restnest_direct_card_refunds (
  stripe_refund_id text primary key,
  payment_id uuid not null references public.restnest_direct_card_payments (id),
  amount_cents integer not null check (amount_cents > 0),
  hostaway_refund_id bigint unique,
  created_at timestamptz not null default now()
);

alter table public.restnest_direct_card_payments enable row level security;
alter table public.restnest_direct_card_refunds enable row level security;
revoke all on public.restnest_direct_card_payments, public.restnest_direct_card_refunds from public, anon, authenticated;
grant select, insert, update on public.restnest_direct_card_payments, public.restnest_direct_card_refunds to service_role;

create function public.claim_restnest_direct_capture(p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare payment public.restnest_direct_card_payments;
begin
  select * into strict payment from public.restnest_direct_card_payments where id = p_id for update;
  if payment.phase <> 'prepared' then
    return to_jsonb(payment);
  end if;

  if payment.details is not null then
    insert into public.hostaway_checkout_handoffs (
      fingerprint, attempt_id, listing_id, total_cents, payment_expected_cents, balance_due_date, payment_method
    ) values (
      payment.booking_key, payment.id, payment.listing_id, payment.total_cents,
      payment.amount_cents, payment.balance_due_date, 'card'
    );
  end if;

  update public.restnest_direct_card_payments set phase = 'capturing'
    where id = p_id returning * into payment;
  return to_jsonb(payment);
end;
$$;

create function public.cancel_restnest_direct_capture(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.restnest_direct_card_payments set phase = 'cancelled'
    where id = p_id and phase in ('prepared', 'capturing');
  if found then
    delete from public.hostaway_checkout_handoffs where attempt_id = p_id and reservation_id is null;
  end if;
end;
$$;

revoke all on function public.claim_restnest_direct_capture(uuid), public.cancel_restnest_direct_capture(uuid) from public, anon, authenticated;
grant execute on function public.claim_restnest_direct_capture(uuid), public.cancel_restnest_direct_capture(uuid) to service_role;
