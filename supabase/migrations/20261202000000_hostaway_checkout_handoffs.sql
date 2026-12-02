create table public.hostaway_checkout_handoffs (
  fingerprint text primary key,
  attempt_id uuid not null unique,
  reservation_id bigint unique,
  created_at timestamptz not null default now()
);

alter table public.hostaway_checkout_handoffs enable row level security;
revoke all on public.hostaway_checkout_handoffs from public, anon, authenticated;
grant select, insert, update on public.hostaway_checkout_handoffs to service_role;
