-- ============================================
-- D1 Index Re-creation After Import
-- ============================================
-- Target: restnest-staging D1 database
-- Purpose: Re-create primary keys and unique constraints
-- after data has been successfully imported from Supabase export
-- ============================================

-- STEP 2: Re-create the primary and unique indexes that were dropped
-- to allow the Supabase export to re-import without "duplicate key" errors.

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

-- ============================================
-- Verification Commands (run after import)
-- ============================================
-- Run these commands after re-creating indexes to verify integrity:
--
--   PRAGMA foreign_key_check;         -- should return no violations
--   PRAGMA integrity_check;            -- should return ok
--
--   SELECT count(*) FROM properties;   -- should return > 0
--   SELECT count(*) FROM bookings;     -- should return > 0
--   SELECT count(*) FROM invoices;     -- should return > 0
--
-- ============================================
-- Notes
-- ============================================
-- - The index names match the original migration SQL files,
--   ensuring referential integrity is maintained.
-- - Run PRAGMA checks after import to catch any corruption early.
-- - These indexes support the foreign key relationships
--   between accounting_bookings, accounting_expenses, and other tables.