-- Add Row-Level Security policies for properties table
-- This ensures hidden properties are protected at the database level

-- Enable RLS on properties table
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;

-- Policy: Public (unauthenticated) users can only read published, non-hidden properties
CREATE POLICY "Public can read published non-hidden properties"
ON properties FOR SELECT
TO anon
USING (status = 'Published' AND hidden = false);

-- Policy: Authenticated users (admin) can read all properties
CREATE POLICY "Authenticated users can read all properties"
ON properties FOR SELECT
TO authenticated
USING (true);

-- Policy: Authenticated users can insert properties
CREATE POLICY "Authenticated users can insert properties"
ON properties FOR INSERT
TO authenticated
WITH CHECK (true);

-- Policy: Authenticated users can update properties
CREATE POLICY "Authenticated users can update properties"
ON properties FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

-- Policy: Authenticated users can delete properties
CREATE POLICY "Authenticated users can delete properties"
ON properties FOR DELETE
TO authenticated
USING (true);
