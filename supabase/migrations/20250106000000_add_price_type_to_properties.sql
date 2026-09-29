-- Add price_type column to properties table
ALTER TABLE properties
ADD COLUMN price_type TEXT NOT NULL DEFAULT 'night' CHECK (price_type IN ('night', 'month'));

-- Add comment to explain the column
COMMENT ON COLUMN properties.price_type IS 'Pricing period: "night" for per-night pricing, "month" for monthly pricing';
