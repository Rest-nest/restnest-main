create table public.guest_booking_invitations (
  reservation_id bigint primary key check (reservation_id > 0),
  guest_email text not null,
  guest_name text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  discarded_at timestamptz
);

create index guest_booking_invitations_pending
  on public.guest_booking_invitations (created_at)
  where sent_at is null and discarded_at is null;

alter table public.guest_booking_invitations enable row level security;
revoke all on public.guest_booking_invitations from public, anon, authenticated;
grant select, insert, update on public.guest_booking_invitations to service_role;
