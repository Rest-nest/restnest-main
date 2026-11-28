-- Optimize Properties Query Performance
-- This migration adds indexes to speed up property queries on the home page

-- Index on status and hidden for faster filtering
CREATE INDEX IF NOT EXISTS idx_properties_status_hidden ON properties(status, hidden) WHERE hidden = false;

-- Index on display_order for sorting
CREATE INDEX IF NOT EXISTS idx_properties_display_order ON properties(display_order) WHERE status = 'Published' AND hidden = false;

-- Index on created_at for secondary sorting
CREATE INDEX IF NOT EXISTS idx_properties_created_at ON properties(created_at DESC) WHERE status = 'Published' AND hidden = false;

-- Index on is_featured for featured properties query
CREATE INDEX IF NOT EXISTS idx_properties_is_featured ON properties(is_featured) WHERE status = 'Published' AND hidden = false;

-- Composite index for property_images lookup
CREATE INDEX IF NOT EXISTS idx_property_images_property_id ON property_images(property_id, order_index);

-- Composite index for property_amenities lookup
CREATE INDEX IF NOT EXISTS idx_property_amenities_property_id ON property_amenities(property_id);

-- Index on slug for property detail pages
CREATE INDEX IF NOT EXISTS idx_properties_slug ON properties(slug) WHERE status = 'Published';

-- Partial index for extraordinary properties (used on home page)
CREATE INDEX IF NOT EXISTS idx_properties_extraordinary ON properties(id, display_order, featured_image_url, title, slug, location, max_guests, bedrooms, bathrooms, price_per_night, price_type)
WHERE status = 'Published' AND hidden = false AND is_extraordinary = true;

-- Enable stats tracking for query optimization
ALTER TABLE properties SET (autovacuum_analyze_scale_factor = 0.05);
ALTER TABLE property_images SET (autovacuum_analyze_scale_factor = 0.05);
ALTER TABLE property_amenities SET (autovacuum_analyze_scale_factor = 0.05);
