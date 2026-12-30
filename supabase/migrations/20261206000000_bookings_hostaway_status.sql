alter table public.bookings
  add column if not exists hostaway_status text;
