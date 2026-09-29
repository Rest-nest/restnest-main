-- Add is_extraordinary column to properties table for home page Extraordinary Spaces section
ALTER TABLE properties
ADD COLUMN is_extraordinary BOOLEAN DEFAULT false;

-- Add comment to explain the column
COMMENT ON COLUMN properties.is_extraordinary IS 'Select properties to display in the "Extraordinary Spaces" section on the home page. Maximum 4 properties should be marked as extraordinary.';

-- Create index for better performance
CREATE INDEX idx_properties_is_extraordinary ON properties(is_extraordinary) WHERE is_extraordinary = true;
