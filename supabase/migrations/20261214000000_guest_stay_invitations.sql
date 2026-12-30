create table public.guest_stay_invitations (
  reservation_id bigint not null check (reservation_id > 0),
  guest_email text not null check (guest_email = lower(btrim(guest_email))),
  last_sent_at timestamptz not null,
  primary key (reservation_id, guest_email)
);

alter table public.guest_stay_invitations enable row level security;
revoke all on public.guest_stay_invitations from public, anon, authenticated;
grant select, insert, update on public.guest_stay_invitations to service_role;
