alter table public.guest_inquiry_finalizations
  add column card_saved_at timestamptz;

grant update (card_saved_at) on public.guest_inquiry_finalizations to service_role;
