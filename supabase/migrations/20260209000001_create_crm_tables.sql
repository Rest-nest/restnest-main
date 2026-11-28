-- RestNest CRM - Core Tables Migration
-- Creates tables for Owners, Guests, Bookings, Re-Engagement, and Activity Logging

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- OWNERS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS owners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  -- Contact Information
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,

  -- Address
  mailing_address TEXT,
  city TEXT,
  province_state TEXT,
  country TEXT,
  postal_code TEXT,

  -- Business Details
  company_name TEXT,
  tax_id TEXT,

  -- Status
  status TEXT DEFAULT 'prospect', -- prospect, in_discussion, signed, live, paused, terminated
  listed_with_restnest BOOLEAN DEFAULT FALSE,
  date_added DATE DEFAULT CURRENT_DATE,
  last_contact_date DATE,
  next_follow_up DATE,

  -- Payment Info (encrypted in production)
  payment_method TEXT, -- bank_transfer, check, wire, email_transfer
  bank_account TEXT,
  routing_number TEXT,

  -- Notes
  notes TEXT,

  -- Metadata
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- ============================================
-- OWNER_PROPERTIES JUNCTION TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS owner_properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  owner_id UUID NOT NULL,
  property_id UUID NOT NULL,

  -- Ownership Details
  ownership_type TEXT DEFAULT 'owner', -- owner, co_owner, manager
  ownership_percentage DECIMAL(5,2), -- for co-owners (0-100)
  commission_rate DECIMAL(5,2), -- management commission %

  -- Dates
  ownership_start_date DATE,
  ownership_end_date DATE,

  -- Status
  is_active BOOLEAN DEFAULT TRUE,

  -- Foreign Keys (added after properties table exists)
  CONSTRAINT owner_properties_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES owners(id) ON DELETE CASCADE,

  CONSTRAINT owner_properties_property_id_fkey
    FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,

  UNIQUE(owner_id, property_id)
);

-- ============================================
-- GUESTS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS guests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  -- Personal Information
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,

  -- Address
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  province_state TEXT,
  postal_code TEXT,
  country TEXT DEFAULT 'CA',

  -- Preferences
  travel_type TEXT, -- family, couples, business, solo, group
  desired_features TEXT[], -- pool, hot_tub, ski_in_out, pet_friendly, etc.
  budget_range TEXT, -- economy, standard, premium, luxury
  preferred_location TEXT,

  -- VIP Status
  is_vip BOOLEAN DEFAULT FALSE,
  vip_level TEXT, -- bronze, silver, gold, platinum

  -- Marketing
  email_marketing_consent BOOLEAN DEFAULT FALSE,
  sms_marketing_consent BOOLEAN DEFAULT FALSE,

  -- Notes & Tags
  notes TEXT,
  tags TEXT[],

  -- Booking History
  repeat_guest BOOLEAN DEFAULT FALSE,
  guest_rating INTEGER CHECK (guest_rating >= 1 AND guest_rating <= 5),
  damage_history BOOLEAN DEFAULT FALSE,
  party_risk TEXT, -- low, medium, high

  -- Source
  source TEXT, -- direct, referral, airbnb, vrbo, website, other
  source_details TEXT,

  -- Status
  is_active BOOLEAN DEFAULT TRUE,
  booked BOOLEAN DEFAULT FALSE,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- ============================================
-- BOOKINGS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  -- Guest & Property Links
  guest_id UUID,
  property_id UUID NOT NULL,
  inquiry_id UUID,

  -- Booking Details
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  nights INTEGER GENERATED ALWAYS AS ((check_out_date - check_in_date)::INTEGER) STORED,
  guests_adults INTEGER DEFAULT 2,
  guests_children INTEGER DEFAULT 0,
  guests_pets INTEGER DEFAULT 0,

  -- Pricing
  base_price NUMERIC(10,2),
  nightly_rate NUMERIC(10,2),
  cleaning_fee NUMERIC(10,2),
  taxes NUMERIC(10,2),
  total_price NUMERIC(10,2),
  currency TEXT DEFAULT 'CAD',

  -- Payment
  payment_status TEXT DEFAULT 'pending', -- pending, partial, paid, refunded
  payment_method TEXT,
  payment_date TIMESTAMPTZ,
  deposit_amount NUMERIC(10,2),
  deposit_paid BOOLEAN DEFAULT FALSE,
  payout_amount NUMERIC(10,2),

  -- Status & Workflow
  status TEXT DEFAULT 'tentative', -- tentative, confirmed, checked_in, checked_out, cancelled, lost
  confirmation_code TEXT UNIQUE,
  platform TEXT, -- direct, airbnb, vrbo, booking_dot_com, hostaway, other

  -- Cancellation
  is_cancelled BOOLEAN DEFAULT FALSE,
  cancellation_date TIMESTAMPTZ,
  cancellation_reason TEXT,
  refund_amount NUMERIC(10,2),

  -- Special Requests
  special_requests TEXT,
  reason_lost TEXT,

  -- Check-in/Check-out
  actual_check_in TIMESTAMPTZ,
  actual_check_out TIMESTAMPTZ,

  -- Review
  guest_rating INTEGER CHECK (guest_rating >= 1 AND guest_rating <= 5),
  guest_review TEXT,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Foreign Keys
  CONSTRAINT bookings_guest_id_fkey
    FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE SET NULL,

  CONSTRAINT bookings_property_id_fkey
    FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,

  CONSTRAINT bookings_inquiry_id_fkey
    FOREIGN KEY (inquiry_id) REFERENCES inquiries(id) ON DELETE SET NULL
);

-- ============================================
-- GUEST_INTERESTS TABLE (Re-Engagement)
-- ============================================
CREATE TABLE IF NOT EXISTS guest_interests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  -- Guest Reference
  guest_id UUID NOT NULL,

  -- Property Requirements
  desired_city TEXT NOT NULL,
  min_bedrooms INTEGER DEFAULT 1,
  desired_amenities TEXT[], -- pool, hot_tub, ski_in_out, etc.
  budget_range TEXT, -- economy, standard, premium, luxury

  -- Date Preferences
  date_range_start DATE,
  date_range_end DATE,
  flexible_dates BOOLEAN DEFAULT FALSE,

  -- Guest Count
  num_guests INTEGER DEFAULT 2,
  num_children INTEGER DEFAULT 0,
  num_pets INTEGER DEFAULT 0,

  -- Special Requirements
  special_requirements TEXT,

  -- Status
  status TEXT DEFAULT 'active', -- active, fulfilled, archived
  fulfilled_by_property_id UUID,
  fulfilled_date DATE,

  -- Inquiry Reference (if came from inquiry)
  inquiry_id UUID,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Foreign Keys
  CONSTRAINT guest_interests_guest_id_fkey
    FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE CASCADE,

  CONSTRAINT guest_interests_property_fkey
    FOREIGN KEY (fulfilled_by_property_id) REFERENCES properties(id) ON DELETE SET NULL,

  CONSTRAINT guest_interests_inquiry_id_fkey
    FOREIGN KEY (inquiry_id) REFERENCES inquiries(id) ON DELETE SET NULL
);

-- ============================================
-- ACTIVITIES TABLE (Activity Log)
-- ============================================
CREATE TABLE IF NOT EXISTS activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),

  -- Entity References (Polymorphic)
  entity_type TEXT NOT NULL, -- 'guest', 'owner', 'booking', 'inquiry', 'property'
  entity_id UUID NOT NULL,

  -- Activity Details
  activity_type TEXT NOT NULL, -- email_sent, call_made, note_added, status_changed, property_viewed, booking_made
  activity_date TIMESTAMPTZ DEFAULT NOW(),

  -- Content
  subject TEXT,
  description TEXT,
  notes TEXT,

  -- Direction
  direction TEXT, -- inbound, outbound, internal
  duration_minutes INTEGER,

  -- User
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Reminders/Follow-ups
  is_follow_up_required BOOLEAN DEFAULT FALSE,
  follow_up_date TIMESTAMPTZ,
  is_completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,

  -- Attachments
  attachments TEXT[] -- array of Supabase storage URLs
);

-- ============================================
-- ADD FOREIGN KEY TO INQUIRIES TABLE
-- ============================================
ALTER TABLE inquiries
ADD COLUMN IF NOT EXISTS guest_id UUID REFERENCES guests(id) ON DELETE SET NULL;

-- ============================================
-- CREATE INDEXES FOR PERFORMANCE
-- ============================================

-- Owners indexes
CREATE INDEX IF NOT EXISTS idx_owners_status ON owners(status);
CREATE INDEX IF NOT EXISTS idx_owners_email ON owners(email);
CREATE INDEX IF NOT EXISTS idx_owners_listed ON owners(listed_with_restnest);

-- Guest indexes
CREATE INDEX IF NOT EXISTS idx_guests_email ON guests(email);
CREATE INDEX IF NOT EXISTS idx_guests_phone ON guests(phone);
CREATE INDEX IF NOT EXISTS idx_guests_booked ON guests(booked);

-- Bookings indexes
CREATE INDEX IF NOT EXISTS idx_bookings_guest_id ON bookings(guest_id);
CREATE INDEX IF NOT EXISTS idx_bookings_property_id ON bookings(property_id);
CREATE INDEX IF NOT EXISTS idx_bookings_dates ON bookings(check_in_date, check_out_date);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);

-- Guest Interests indexes
CREATE INDEX IF NOT EXISTS idx_guest_interests_status ON guest_interests(status);
CREATE INDEX IF NOT EXISTS idx_guest_interests_city ON guest_interests(desired_city);
CREATE INDEX IF NOT EXISTS idx_guest_interests_bedrooms ON guest_interests(min_bedrooms);

-- Activities indexes
CREATE INDEX IF NOT EXISTS idx_activities_entity ON activities(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_followup ON activities(is_follow_up_required, follow_up_date);

-- ============================================
-- ENABLE ROW LEVEL SECURITY
-- ============================================

ALTER TABLE owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE owner_properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_interests ENABLE ROW LEVEL SECURITY;
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;

-- ============================================
-- CREATE RLS POLICIES
-- ============================================

CREATE POLICY "Authenticated users can manage owners"
ON owners FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Authenticated users can manage guests"
ON guests FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Authenticated users can manage bookings"
ON bookings FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Authenticated users can manage guest_interests"
ON guest_interests FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Authenticated users can manage activities"
ON activities FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Authenticated users can manage owner_properties"
ON owner_properties FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- ============================================
-- CREATE UPDATED_AT TRIGGER FUNCTION
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- CREATE TRIGGERS FOR UPDATED_AT
-- ============================================

CREATE TRIGGER update_owners_updated_at
  BEFORE UPDATE ON owners
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_guests_updated_at
  BEFORE UPDATE ON guests
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_bookings_updated_at
  BEFORE UPDATE ON bookings
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_guest_interests_updated_at
  BEFORE UPDATE ON guest_interests
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_owner_properties_updated_at
  BEFORE UPDATE ON owner_properties
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- COMMENTS FOR DOCUMENTATION
-- ============================================

COMMENT ON TABLE owners IS 'Property owners with contact details, status tracking, and payment information';
COMMENT ON TABLE owner_properties IS 'Junction table linking owners to properties with ownership details and commissions';
COMMENT ON TABLE guests IS 'Guest/customer profiles with preferences, booking history, and VIP status';
COMMENT ON TABLE bookings IS 'Confirmed reservations with pricing, payments, and check-in/out tracking';
COMMENT ON TABLE guest_interests IS 'Guest property requirements for re-engagement when matching properties become available';
COMMENT ON TABLE activities IS 'Activity log tracking all interactions with guests, owners, and bookings';
