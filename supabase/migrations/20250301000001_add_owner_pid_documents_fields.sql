-- Add PID and Documents fields to owners table
-- Migration: 20250301000001_add_owner_pid_documents_fields.sql

-- Add PID (Property ID) field
ALTER TABLE owners ADD COLUMN IF NOT EXISTS pid TEXT;

-- Add documents field (JSONB array for storing uploaded document metadata)
ALTER TABLE owners ADD COLUMN IF NOT EXISTS documents JSONB DEFAULT '[]'::jsonb;

-- Add index on documents for faster queries
CREATE INDEX IF NOT EXISTS owners_documents_gin_idx ON owners USING GIN (documents);

-- Add comment for documentation
COMMENT ON COLUMN owners.pid IS 'Property Identification Number (e.g., 000-000-000)';
COMMENT ON COLUMN owners.documents IS 'Array of uploaded owner documents with metadata (name, url, uploaded_at)';
