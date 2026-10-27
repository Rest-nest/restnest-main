-- Staging-only checkout projection. Browser roles cannot read checkout payloads.
alter table public.bookings
  add column if not exists booking_property_title text;

create table if not exists public.staging_checkout_attempts (
  id text primary key check (id ~ '^[a-f0-9]{64}$'),
  owner_hash text not null check (owner_hash ~ '^[a-f0-9]{64}$'),
  reservation_number text not null unique,
  booking_id uuid references public.bookings(id) on delete set null,
  guest_email text not null,
  state text not null check (state in ('quoted', 'ready', 'requires_action', 'pending', 'paid', 'failed')),
  expires_at timestamptz not null,
  attempt jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists staging_checkout_attempts_guest_idx
  on public.staging_checkout_attempts(lower(guest_email), updated_at desc);

alter table public.staging_checkout_attempts enable row level security;
revoke all on public.staging_checkout_attempts from public, anon, authenticated;
grant all on public.staging_checkout_attempts to service_role;

comment on table public.staging_checkout_attempts is
  'Staging simulation state only. It must never be used for live Hostaway or Stripe mutations.';
