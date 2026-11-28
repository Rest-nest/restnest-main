# RestNest CRM System Implementation Plan

## Overview

Implement a comprehensive CRM system for RestNest Hospitality to manage:
- **Property Owners** - Track property ownership, commissions, and communications
- **Guests/Customers** - Manage guest profiles, booking history, and re-engagement
- **Re-Engagement Module** - Match new properties to past guest inquiries automatically

---

## Database Schema

### Tables to Create:

#### 1. `owners` Table
```sql
CREATE TABLE owners (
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
  status TEXT DEFAULT 'prospect',
  listed_with_restnest BOOLEAN DEFAULT FALSE,
  date_added DATE DEFAULT CURRENT_DATE,
  last_contact_date DATE,
  next_follow_up DATE,

  -- Payment Info
  payment_method TEXT,
  bank_account TEXT,
  routing_number TEXT,

  -- Notes
  notes TEXT,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
```

#### 2. `owner_properties` Table (Junction)
```sql
CREATE TABLE owner_properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  owner_id UUID NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,

  ownership_type TEXT DEFAULT 'owner',
  ownership_percentage DECIMAL(5,2),
  commission_rate DECIMAL(5,2),

  ownership_start_date DATE,
  ownership_end_date DATE,
  is_active BOOLEAN DEFAULT TRUE,

  UNIQUE(owner_id, property_id)
);
```

#### 3. `guests` Table
```sql
CREATE TABLE guests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,

  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  province_state TEXT,
  postal_code TEXT,
  country TEXT DEFAULT 'CA',

  travel_type TEXT,
  desired_features TEXT[],
  budget_range TEXT,
  preferred_location TEXT,

  is_vip BOOLEAN DEFAULT FALSE,
  vip_level TEXT,

  email_marketing_consent BOOLEAN DEFAULT FALSE,
  sms_marketing_consent BOOLEAN DEFAULT FALSE,

  notes TEXT,
  tags TEXT[],

  repeat_guest BOOLEAN DEFAULT FALSE,
  guest_rating INTEGER CHECK (guest_rating >= 1 AND guest_rating <= 5),
  damage_history BOOLEAN DEFAULT FALSE,
  party_risk TEXT,

  source TEXT,
  source_details TEXT,

  is_active BOOLEAN DEFAULT TRUE,
  booked BOOLEAN DEFAULT FALSE,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
```

#### 4. `bookings` Table
```sql
CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
  property_id UUID NOT NULL REFERENCES properties(id),
  inquiry_id UUID REFERENCES inquiries(id) ON DELETE SET NULL,

  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  nights INTEGER GENERATED ALWAYS AS (DATE_PART('day', check_out_date - check_in_date)::INTEGER) STORED,

  guests_adults INTEGER DEFAULT 2,
  guests_children INTEGER DEFAULT 0,
  guests_pets INTEGER DEFAULT 0,

  base_price NUMERIC(10,2),
  nightly_rate NUMERIC(10,2),
  cleaning_fee NUMERIC(10,2),
  taxes NUMERIC(10,2),
  total_price NUMERIC(10,2),
  currency TEXT DEFAULT 'CAD',

  payment_status TEXT DEFAULT 'pending',
  payment_method TEXT,
  payment_date TIMESTAMPTZ,
  deposit_amount NUMERIC(10,2),
  deposit_paid BOOLEAN DEFAULT FALSE,
  payout_amount NUMERIC(10,2),

  status TEXT DEFAULT 'tentative',
  confirmation_code TEXT UNIQUE,
  platform TEXT,

  is_cancelled BOOLEAN DEFAULT FALSE,
  cancellation_date TIMESTAMPTZ,
  cancellation_reason TEXT,
  refund_amount NUMERIC(10,2),

  special_requests TEXT,
  reason_lost TEXT,

  actual_check_in TIMESTAMPTZ,
  actual_check_out TIMESTAMPTZ,

  guest_rating INTEGER CHECK (guest_rating >= 1 AND guest_rating <= 5),
  guest_review TEXT,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
```

#### 5. `guest_interests` Table (Re-Engagement)
```sql
CREATE TABLE guest_interests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,

  desired_city TEXT NOT NULL,
  min_bedrooms INTEGER DEFAULT 1,
  desired_amenities TEXT[],
  budget_range TEXT,

  date_range_start DATE,
  date_range_end DATE,
  flexible_dates BOOLEAN DEFAULT FALSE,

  num_guests INTEGER DEFAULT 2,
  num_children INTEGER DEFAULT 0,
  num_pets INTEGER DEFAULT 0,

  special_requirements TEXT,

  status TEXT DEFAULT 'active',
  fulfilled_by_property_id UUID REFERENCES properties(id),
  fulfilled_date DATE,

  inquiry_id UUID REFERENCES inquiries(id) ON DELETE SET NULL,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
```

#### 6. `activities` Table (Activity Log)
```sql
CREATE TABLE activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),

  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,

  activity_type TEXT NOT NULL,
  activity_date TIMESTAMPTZ DEFAULT NOW(),

  subject TEXT,
  description TEXT,
  notes TEXT,

  direction TEXT,
  duration_minutes INTEGER,

  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,

  is_follow_up_required BOOLEAN DEFAULT FALSE,
  follow_up_date TIMESTAMPTZ,
  is_completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMPTZ,

  attachments TEXT[]
);
```

---

## Implementation Order

### Phase 1: Database Setup
1. Create migration file with all tables
2. Add foreign keys to existing inquiries table
3. Create indexes for performance
4. Enable RLS policies
5. Create updated_at triggers
6. Run migrations in Supabase

### Phase 2: TypeScript Types
Add CRM interfaces to `src/lib/supabase.ts`

### Phase 3: Data Hooks
Create hooks following existing patterns:
- `src/hooks/useOwners.ts`
- `src/hooks/useGuests.ts`
- `src/hooks/useBookings.ts`
- `src/hooks/useGuestInterests.ts`
- `src/hooks/useActivities.ts`

### Phase 4: Admin Components

#### Owners Management
- `src/components/admin/OwnersManager.tsx`
- `src/components/admin/OwnerForm.tsx`

Features:
- Card-based list layout
- Search by name, email, phone
- Filter by status, listed_with_restnest
- Status badges (prospect, signed, live, etc.)
- Show property count per owner
- Last contact date & next follow-up

#### Guests Management
- `src/components/admin/GuestsManager.tsx`
- `src/components/admin/GuestForm.tsx`

Features:
- Card-based list layout
- Search by name, email, phone
- Filter by: booked, vip_level, travel_type, budget_range
- VIP badge display
- Repeat guest indicator
- Tags display
- Link to inquiries and bookings

#### Bookings Management
- `src/components/admin/BookingsManager.tsx`
- `src/components/admin/BookingForm.tsx`

Features:
- Table layout with sortable columns
- Filter by status, date range, property, guest
- Status badges (tentative, confirmed, checked_in, etc.)
- Payment status tracking
- Link to guest and property details

#### Re-Engagement Dashboard
- `src/components/admin/ReEngagementDashboard.tsx`

Features:
- Auto-match new properties to guest interests
- Show matching score (%)
- One-click to contact guest
- Conversion tracking

#### Activity Timeline
- `src/components/admin/ActivityTimeline.tsx`

Features:
- Show activity history for any entity
- Add notes, calls, emails
- Follow-up reminders
- Timeline visualization

### Phase 5: Navigation Update
Update `src/components/admin/Sidebar.tsx` to add:
- Owners
- Guests
- Bookings
- Re-Engagement

### Phase 6: Data Migration
Migrate existing inquiries to guests table

---

## Files to Create

**Database:**
- `supabase/migrations/20260209000001_create_crm_tables.sql`
- `supabase/migrations/20260209000002_property_matching_trigger.sql`
- `supabase/migrations/20260209000003_migrate_inquiries_to_guests.sql`

**Hooks:**
- `src/hooks/useOwners.ts`
- `src/hooks/useGuests.ts`
- `src/hooks/useBookings.ts`
- `src/hooks/useGuestInterests.ts`
- `src/hooks/useActivities.ts`

**Components:**
- `src/components/admin/OwnersManager.tsx`
- `src/components/admin/OwnerForm.tsx`
- `src/components/admin/GuestsManager.tsx`
- `src/components/admin/GuestForm.tsx`
- `src/components/admin/BookingsManager.tsx`
- `src/components/admin/BookingForm.tsx`
- `src/components/admin/ReEngagementDashboard.tsx`
- `src/components/admin/ActivityTimeline.tsx`

**Utils:**
- `src/lib/matchingAlgorithm.ts`

---

## Testing Checklist

- [ ] Create owner and link to property
- [ ] Create guest from inquiry
- [ ] Create booking from guest
- [ ] Add activity log entries
- [ ] Test guest matching algorithm
- [ ] Verify re-engagement dashboard
- [ ] Test follow-up reminders
- [ ] Verify RLS policies
- [ ] Test search and filters
