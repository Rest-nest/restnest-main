alter table public.hostaway_checkout_handoffs
  add column payment_method text not null default 'card'
    check (payment_method in ('card', 'etransfer')),
  add column transfer_email text;
