-- Add Hostaway integration fields to properties table
ALTER TABLE properties ADD COLUMN IF NOT EXISTS hostaway_connected BOOLEAN DEFAULT FALSE;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS hostaway_listing_id INTEGER;

-- Add comment to document the fields
COMMENT ON COLUMN properties.hostaway_connected IS 'Whether this property is connected to Hostaway for real-time availability and direct booking';
COMMENT ON COLUMN properties.hostaway_listing_id IS 'The Hostaway listing ID that this property is linked to';
