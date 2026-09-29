-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- ACCOUNTING OWNERS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS accounting_owners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  name TEXT NOT NULL,
  contact TEXT
);

-- ============================================
-- ACCOUNTING HOUSES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS accounting_houses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  owner_id UUID REFERENCES accounting_owners(id) ON DELETE CASCADE
);

-- ============================================
-- ACCOUNTING BOOKINGS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS accounting_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  house_id UUID REFERENCES accounting_houses(id) ON DELETE CASCADE,
  house_name TEXT,
  guest TEXT NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  owner_net NUMERIC(10,2) NOT NULL
);

-- ============================================
-- ACCOUNTING EXPENSES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS accounting_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  house_id UUID REFERENCES accounting_houses(id) ON DELETE CASCADE,
  house_name TEXT,
  description TEXT NOT NULL,
  date DATE NOT NULL,
  amount NUMERIC(10,2) NOT NULL
);

-- ============================================
-- ACCOUNTING PAYOUTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS accounting_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  owner_id UUID REFERENCES accounting_owners(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  method TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL
);

-- ============================================
-- ACCOUNTING INVOICES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS accounting_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  vendor TEXT NOT NULL,
  description TEXT NOT NULL,
  date DATE NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  type TEXT CHECK (type IN ('business', 'owner')) NOT NULL,
  owner_id UUID REFERENCES accounting_owners(id) ON DELETE SET NULL,
  owner_name TEXT,
  house_note TEXT,
  note TEXT,
  status TEXT CHECK (status IN ('todo', 'done')) NOT NULL,
  created_by TEXT,
  file_url TEXT,
  file_name TEXT,
  google_drive_sync BOOLEAN DEFAULT FALSE,
  google_drive_file_id TEXT,
  google_drive_link TEXT,
  last_synced_to_drive TIMESTAMPTZ
);

-- ============================================
-- ENABLE ROW LEVEL SECURITY
-- ============================================
ALTER TABLE accounting_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_houses ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_invoices ENABLE ROW LEVEL SECURITY;

-- ============================================
-- CREATE RLS POLICIES (Admin Access)
-- ============================================
CREATE POLICY "Authenticated users can manage accounting_owners" ON accounting_owners FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users can manage accounting_houses" ON accounting_houses FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users can manage accounting_bookings" ON accounting_bookings FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users can manage accounting_expenses" ON accounting_expenses FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users can manage accounting_payouts" ON accounting_payouts FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated users can manage accounting_invoices" ON accounting_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
