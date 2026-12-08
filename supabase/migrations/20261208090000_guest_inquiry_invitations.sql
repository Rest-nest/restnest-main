create table public.guest_inquiry_invitations (
  reservation_id bigint not null check (reservation_id > 0),
  guest_email text not null check (guest_email = lower(btrim(guest_email))),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz,
  confirmation_sent_at timestamptz,
  primary key (reservation_id, guest_email)
);

create index guest_inquiry_invitations_email on public.guest_inquiry_invitations (guest_email);

alter table public.guest_inquiry_invitations enable row level security;
revoke all on public.guest_inquiry_invitations from public, anon, authenticated;
grant select, insert, update on public.guest_inquiry_invitations to service_role;
