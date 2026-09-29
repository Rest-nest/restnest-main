-- Add display_order column to properties table for custom sorting
ALTER TABLE properties
ADD COLUMN display_order INTEGER DEFAULT 0;

-- Create index for better performance when sorting
CREATE INDEX idx_properties_display_order ON properties(display_order DESC, created_at DESC);

-- Add comment to explain the column
COMMENT ON COLUMN properties.display_order IS 'Custom display order for properties listing page. Higher numbers appear first. 0 = default order.';
