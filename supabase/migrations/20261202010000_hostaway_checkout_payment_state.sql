alter table public.hostaway_checkout_handoffs
  add column payment_expected_cents bigint,
  add column total_cents bigint,
  add column balance_due_date date,
  add column listing_id bigint,
  add column submitted_at timestamptz;
