-- ============================================
-- D1 Index Cleanup for Row Import
-- ============================================
-- Target: restnest-staging D1 database
-- Purpose: Drop conflicting indexes so Supabase export can re-import
-- Then re-create primary keys after data is loaded
-- ============================================

-- STEP 1: Drop conflicting indexes that prevent re-import
-- These indexes already exist from the 4 migration SQL files,
-- and the Supabase export contains DDL that tries to recreate them,
-- causing "duplicate key" conflicts.

-- Drop the primary key on accounting_bookings (temporarily)
-- The data will be re-inserted without this index initially,
-- then re-created after import completes.
DROP INDEX IF EXISTS idx_accounting_bookings_accounting_bookings_pkey;

-- Drop the unique key on accounting_expenses (invoice_id key)
-- This uniqueness constraint will be re-added after data load.
DROP INDEX IF EXISTS idx_accounting_expenses_accounting_expenses_invoice_id_key;

-- Drop the owner index on accounting_expenses
DROP INDEX IF EXISTS idx_accounting_expenses_accounting_expenses_owner_id_idx;

-- Drop the primary key on accounting_expenses
DROP INDEX IF EXISTS idx_accounting_expenses_accounting_expenses_pkey;

-- STEP 2: After data import is complete, re-create the indexes:

-- Re-create primary key on accounting_bookings
CREATE UNIQUE INDEX idx_accounting_bookings_accounting_bookings_pkey
ON accounting_bookings (id);

-- Re-create unique key on accounting_expenses (invoice_id)
CREATE UNIQUE INDEX idx_accounting_expenses_accounting_expenses_invoice_id_key
ON accounting_expenses (invoice_id);

-- Re-create owner index on accounting_expenses
CREATE INDEX idx_accounting_expenses_accounting_expenses_owner_id_idx
ON accounting_expenses (owner_id);

-- Re-create primary key on accounting_expenses
CREATE UNIQUE INDEX idx_accounting_expenses_accounting_expenses_pkey
ON accounting_expenses (id);

-- STEP 3: Same for any other tables with index conflicts
-- Run: wrangler d1 execute restnest-staging --file /tmp/drop_indexes_for_import.sql
-- Then: wrangler d1 execute restnest-staging --file /tmp/source-d1-full.sql
-- Then: wrangler d1 execute restnest-staging --file /tmp/recreate_indexes.sql

-- VERIFICATION after import:
--   PRAGMA foreign_key_check;         -- should return no violations
--   PRAGMA integrity_check;            -- should return ok
--   SELECT count(*) FROM properties;   -- should return rows > 0
--   SELECT count(*) FROM bookings;     -- should return rows > 0
--   SELECT count(*) FROM invoices;     -- should return rows > 0

-- ============================================
-- NOTES
-- ============================================
-- - The source Supabase export likely contains its own CREATE INDEX statements
--   that conflict with the migration SQL indexes. Dropping first resolves this.
-- - After import, re-create indexes with the same names to maintain referential integrity.
-- - Run PRAGMA checks after each step to catch corruption early.
-- - This script should be run via: wrangler d1 execute restnest-staging --remote --file SQL/drop_indexes_for_import.sql
