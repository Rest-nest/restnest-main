alter table public.guest_guide_recommendations
  add column if not exists image_url text,
  add column if not exists image_alt text;
