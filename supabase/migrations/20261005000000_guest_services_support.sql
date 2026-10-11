-- Local preparation only. Apply to isolated staging before enabling either flag.
-- Does not modify existing guests, bookings or accounting records.
create table if not exists public.guest_service_offers (
  id uuid primary key default gen_random_uuid(),
  area_id uuid references public.guest_guide_areas(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text not null default 'Concierge',
  price_cents integer check (price_cents >= 0),
  currency text not null default 'CAD' check (currency ~ '^[A-Z]{3}$'),
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.guest_support_requests (
  id uuid primary key,
  reservation_id text not null,
  guest_email text not null,
  offer_id uuid references public.guest_service_offers(id) on delete restrict,
  topic text not null check (topic in ('Arrival & access', 'Something in the home', 'Concierge request', 'Missing points', 'Payment question', 'Other question')),
  message text not null check (char_length(message) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  reply text check (char_length(reply) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists guest_support_booking_idx on public.guest_support_requests(reservation_id, guest_email, created_at desc);
alter table public.guest_service_offers enable row level security;
alter table public.guest_support_requests enable row level security;
revoke all on public.guest_service_offers, public.guest_support_requests from anon, authenticated;
grant select, insert, update on public.guest_service_offers to authenticated;
grant select on public.guest_support_requests to authenticated;
grant update (status, reply) on public.guest_support_requests to authenticated;
grant all on public.guest_service_offers, public.guest_support_requests to service_role;

-- Explicit staff membership is required; guest sessions never use Supabase Auth.
create policy "Staff manage guest services" on public.guest_service_offers
  for all to authenticated
  using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin', 'super_admin')))
  with check (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin', 'super_admin')));
create policy "Staff read guest support" on public.guest_support_requests
  for select to authenticated
  using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin', 'super_admin')));
create policy "Staff respond to guest support" on public.guest_support_requests
  for update to authenticated
  using (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin', 'super_admin')))
  with check (exists (select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin', 'super_admin')));
