alter table public.hostaway_checkout_handoffs
  add column staff_resolution text check (staff_resolution in ('received', 'cancelled')),
  add column staff_resolution_by uuid,
  add column staff_resolution_started_at timestamptz;
