ALTER TABLE public.properties
ADD COLUMN IF NOT EXISTS where_youll_sleep JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.properties.where_youll_sleep IS
'Flexible list of sleeping arrangements for a property detail page. Each item can include image_url, title, and description.';
