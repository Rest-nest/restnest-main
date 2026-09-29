ALTER TABLE public.properties
ADD COLUMN IF NOT EXISTS image_category_config JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.properties.image_category_config IS
'Flexible property image category definitions for grouped gallery rendering. Each item can include id, slug, name, display_order, and max_images.';
