alter table public.bookings
  add column if not exists hostaway_reservation_id bigint,
  add column if not exists managed_by_hostaway boolean not null default false;
create unique index if not exists bookings_hostaway_reservation_unique
  on public.bookings(hostaway_reservation_id);
create index if not exists bookings_guest_active_idx on public.bookings(guest_id, is_cancelled, status);
comment on column public.bookings.managed_by_hostaway is
  'When true, reservation identity, dates, pricing and payment status are synchronized from Hostaway.';
