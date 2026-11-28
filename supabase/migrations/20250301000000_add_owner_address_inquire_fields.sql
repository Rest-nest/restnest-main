-- Add Owner Information fields
ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_name TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_email TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_phone TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_documents JSONB DEFAULT '[]'::jsonb;

-- Add Address fields
ALTER TABLE properties ADD COLUMN IF NOT EXISTS street_address TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS state TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS postal_code TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS country TEXT;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS pid TEXT;

-- Update price_type to include 'inquire' option
ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_price_type_check;
ALTER TABLE properties ADD CONSTRAINT properties_price_type_check CHECK (price_type IN ('night', 'month', 'inquire'));
