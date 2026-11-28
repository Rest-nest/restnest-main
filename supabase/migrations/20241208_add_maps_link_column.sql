-- Add maps_link column to properties table
ALTER TABLE properties
ADD COLUMN IF NOT EXISTS maps_link TEXT NULL;