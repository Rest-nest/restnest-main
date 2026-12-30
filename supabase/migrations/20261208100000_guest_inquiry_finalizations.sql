create table public.guest_inquiry_finalizations (
  reservation_id bigint primary key,
  guest_email text not null,
  setup_intent_id text not null unique,
  terms jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (reservation_id, guest_email)
    references public.guest_inquiry_invitations (reservation_id, guest_email)
);

alter table public.guest_inquiry_finalizations enable row level security;
revoke all on public.guest_inquiry_finalizations from public, anon, authenticated;
grant select, insert on public.guest_inquiry_finalizations to service_role;
