alter table public.staging_checkout_attempts
  add column if not exists stripe_payment_intent_id text,
  add column if not exists stripe_payment_status text,
  add column if not exists stripe_last_event_id text;

create unique index if not exists staging_checkout_attempts_stripe_intent_idx
  on public.staging_checkout_attempts(stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

comment on column public.staging_checkout_attempts.stripe_payment_intent_id is
  'Stripe test-mode PaymentIntent only. Live Stripe objects are rejected by the staging application.';
