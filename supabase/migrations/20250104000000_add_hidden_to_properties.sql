-- Add hidden field to properties table
-- This allows properties to be hidden from listings but still accessible via direct link

ALTER TABLE properties
ADD COLUMN IF NOT EXISTS hidden BOOLEAN DEFAULT false NOT NULL;

-- Add index for better query performance
CREATE INDEX IF NOT EXISTS idx_properties_hidden ON properties(hidden);

-- Add comment to explain the column
COMMENT ON COLUMN properties.hidden IS 'When true, property is hidden from public listings but still accessible via direct link';
