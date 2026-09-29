-- Add latitude and longitude columns to properties table for Google Maps integration
ALTER TABLE properties
ADD COLUMN IF NOT EXISTS latitude DECIMAL(10, 8),
ADD COLUMN IF NOT EXISTS longitude DECIMAL(11, 8);

-- Add comments for documentation
COMMENT ON COLUMN properties.latitude IS 'GPS latitude coordinate for Google Maps display';
COMMENT ON COLUMN properties.longitude IS 'GPS longitude coordinate for Google Maps display';
