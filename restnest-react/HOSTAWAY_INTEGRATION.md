# Hostaway Integration Task Document

## Overview
Integrate Hostaway API with RestNest to enable real-time calendar availability display and direct booking functionality for connected properties.

---

## Table of Contents
1. [Project Context](#project-context)
2. [API Information](#api-information)
3. [Requirements Summary](#requirements-summary)
4. [Technical Tasks](#technical-tasks)
5. [UI/UX Specifications](#uiux-specifications)
6. [Data Flow](#data-flow)
7. [Error Handling](#error-handling)
8. [Testing Checklist](#testing-checklist)

---

## Project Context

### Current Stack
- **Admin Panel**: React + TypeScript (Vite) - `C:\Users\A9eel\Desktop\restnest\`
- **Frontend Website**: React + TypeScript (Vite) - `C:\Users\A9eel\Desktop\restnest\restnest-react\`
- **Database**: Supabase
- **Current Booking Flow**: Inquiry form only (no direct booking)

### Relevant Files

#### Admin Panel (`C:\Users\A9eel\Desktop\restnest\`)
| File | Purpose |
|------|---------|
| `src/components/admin/PropertyForm.tsx` | Property create/edit form |
| `src/hooks/useProperties.ts` | Properties CRUD hook |
| `src/lib/supabase.ts` | Supabase client & types |

#### Frontend Website (`C:\Users\A9eel\Desktop\restnest\restnest-react\`)
| File | Purpose |
|------|---------|
| `src/pages/PropertyPage.tsx` | Property detail page with booking form |
| `src/lib/supabase.ts` | Supabase client & Property types |
| `src/lib/queries.ts` | Data fetching functions |

---

## API Information

### Hostaway API
- **Documentation**: https://api.hostaway.com/documentation
- **Base URL**: `https://api.hostaway.com/v1`
- **Authentication**: OAuth2 (Client Credentials Grant)

### Required Endpoints
| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/accessTokens` | POST | Get OAuth access token |
| `/listings` | GET | Fetch all Hostaway listings for dropdown |
| `/listings/{id}` | GET | Get single listing details |
| `/listings/{id}/calendar` | GET | Get availability calendar |
| `/listings/{id}/calendarPricing` | GET | Get pricing per date |
| `/reservations` | POST | Create a new reservation |

### Authentication Flow
```
1. POST https://api.hostaway.com/v1/accessTokens
   Body: {
     "grant_type": "client_credentials",
     "client_id": "{HOSTAWAY_CLIENT_ID}",
     "client_secret": "{HOSTAWAY_CLIENT_SECRET}",
     "scope": "general"
   }
2. Response: { "access_token": "xxx", "expires_in": 3600 }
3. Use token in header: Authorization: Bearer {access_token}
```

### Environment Variables Required

**Admin Panel** (`C:\Users\A9eel\Desktop\restnest\.env`):
```env
VITE_HOSTAWAY_CLIENT_ID=your_client_id
VITE_HOSTAWAY_CLIENT_SECRET=your_client_secret
```

**Frontend Website** (`C:\Users\A9eel\Desktop\restnest\restnest-react\.env`):
```env
VITE_HOSTAWAY_CLIENT_ID=your_client_id
VITE_HOSTAWAY_CLIENT_SECRET=your_client_secret
```

> **Note**: For production, API calls should be proxied through Supabase Edge Functions to protect credentials.

---

## Requirements Summary

| Requirement | Decision |
|-------------|----------|
| Admin checkbox location | Existing `PropertyForm.tsx` (clean integration) |
| Property matching method | Dropdown selection from Hostaway listings |
| Calendar display | Availability + Pricing + Minimum stay |
| Booking flow | Complete on-site, use Hostaway hosted checkout for payment |
| Payment processing | Hostaway hosted checkout page (redirect & return) |
| Guest info collected | Name, email, phone, guests count, check-in/out dates |
| Data sync frequency | Real-time (fetch on page load) |
| Non-Hostaway properties | Keep existing inquiry form unchanged |
| Error handling | Show error message to user |
| Booking confirmation | Display on site, Hostaway handles emails |
| Price display | Base price only (fees shown at checkout) |
| Cancellation policy | Do not display |
| Multi-unit support | Not required |

---

## Technical Tasks

### Phase 1: Database Schema Updates

#### Task 1.1: Add Hostaway Fields to Properties Table

Create migration file: `supabase/migrations/YYYYMMDD_add_hostaway_fields.sql`

```sql
ALTER TABLE properties ADD COLUMN IF NOT EXISTS hostaway_connected BOOLEAN DEFAULT FALSE;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS hostaway_listing_id INTEGER;
```

---

### Phase 2: Admin Panel Updates

> **Location**: `C:\Users\A9eel\Desktop\restnest\`

#### Task 2.1: Create Hostaway API Service

Create new file: `src/services/hostawayService.ts`

```typescript
// Hostaway API Service for Admin Panel

interface HostawayListing {
  id: number;
  name: string;
  address: string;
  // Add other fields as needed
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
}

// Token cache
let cachedToken: string | null = null;
let tokenExpiry: number = 0;

export async function getAccessToken(): Promise<string> {
  // Return cached token if still valid (with 5-minute buffer)
  if (cachedToken && Date.now() < tokenExpiry - 300000) {
    return cachedToken;
  }

  const response = await fetch('https://api.hostaway.com/v1/accessTokens', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: import.meta.env.VITE_HOSTAWAY_CLIENT_ID,
      client_secret: import.meta.env.VITE_HOSTAWAY_CLIENT_SECRET,
      scope: 'general'
    })
  });

  if (!response.ok) {
    throw new Error('Failed to get Hostaway access token');
  }

  const data: TokenResponse = await response.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in * 1000);

  return cachedToken;
}

export async function getListings(): Promise<HostawayListing[]> {
  const token = await getAccessToken();

  const response = await fetch('https://api.hostaway.com/v1/listings', {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    }
  });

  if (!response.ok) {
    throw new Error('Failed to fetch Hostaway listings');
  }

  const data = await response.json();
  return data.result || [];
}

export async function getListingDetails(listingId: number): Promise<HostawayListing> {
  const token = await getAccessToken();

  const response = await fetch(`https://api.hostaway.com/v1/listings/${listingId}`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    }
  });

  if (!response.ok) {
    throw new Error('Failed to fetch Hostaway listing details');
  }

  const data = await response.json();
  return data.result;
}
```

#### Task 2.2: Update PropertyForm.tsx

**File**: `src/components/admin/PropertyForm.tsx`

Add Hostaway integration section to the existing form:

**1. Add state variables** (around line 85, after existing formData):

```typescript
const [formData, setFormData] = useState({
  // ... existing fields ...

  // Hostaway Integration (NEW)
  hostaway_connected: property?.hostaway_connected || false,
  hostaway_listing_id: property?.hostaway_listing_id || null,
});

// Hostaway state (NEW)
const [hostawayListings, setHostawayListings] = useState<any[]>([]);
const [loadingHostaway, setLoadingHostaway] = useState(false);
const [hostawayError, setHostawayError] = useState<string | null>(null);
```

**2. Add effect to fetch Hostaway listings** (after existing useEffects):

```typescript
// Fetch Hostaway listings when checkbox is checked
useEffect(() => {
  const fetchHostawayListings = async () => {
    if (!formData.hostaway_connected) {
      setHostawayListings([]);
      return;
    }

    try {
      setLoadingHostaway(true);
      setHostawayError(null);
      const listings = await getListings();
      setHostawayListings(listings);
    } catch (error) {
      console.error('Error fetching Hostaway listings:', error);
      setHostawayError('Failed to load Hostaway listings. Please check your API credentials.');
    } finally {
      setLoadingHostaway(false);
    }
  };

  fetchHostawayListings();
}, [formData.hostaway_connected]);
```

**3. Add Hostaway fields to save function** (in propertyData object):

```typescript
const propertyData = {
  // ... existing fields ...

  // Hostaway Integration (NEW)
  hostaway_connected: formData.hostaway_connected,
  hostaway_listing_id: formData.hostaway_connected ? formData.hostaway_listing_id : null,
};
```

**4. Add UI section** (in the sidebar, after the "Hide from Listings" checkbox section):

```tsx
{/* Hostaway Integration */}
<Card>
  <CardHeader>
    <CardTitle>Hostaway Integration</CardTitle>
  </CardHeader>
  <CardContent className="space-y-4">
    <div className="flex items-center space-x-2">
      <Checkbox
        id="hostaway_connected"
        checked={formData.hostaway_connected}
        onCheckedChange={(checked) => {
          handleInputChange('hostaway_connected', checked);
          if (!checked) {
            handleInputChange('hostaway_listing_id', null);
          }
        }}
      />
      <Label htmlFor="hostaway_connected" className="text-sm font-medium leading-none">
        Connect to Hostaway
      </Label>
    </div>

    {formData.hostaway_connected && (
      <>
        {loadingHostaway ? (
          <div className="text-sm text-gray-500">Loading Hostaway listings...</div>
        ) : hostawayError ? (
          <div className="text-sm text-red-500">{hostawayError}</div>
        ) : (
          <div>
            <Label htmlFor="hostaway_listing">Select Hostaway Listing</Label>
            <Select
              value={formData.hostaway_listing_id?.toString() || ''}
              onValueChange={(value) => handleInputChange('hostaway_listing_id', parseInt(value))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select a listing" />
              </SelectTrigger>
              <SelectContent>
                {hostawayListings.map((listing) => (
                  <SelectItem key={listing.id} value={listing.id.toString()}>
                    {listing.name} - {listing.address}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <p className="text-xs text-gray-500">
          When connected, this property will show real-time availability and allow direct bookings through Hostaway.
        </p>
      </>
    )}
  </CardContent>
</Card>
```

#### Task 2.3: Update Property Types

**File**: `src/lib/supabase.ts`

Add Hostaway fields to Property interface:

```typescript
export interface Property {
  // ... existing fields ...

  // Hostaway Integration
  hostaway_connected?: boolean;
  hostaway_listing_id?: number | null;
}
```

---

### Phase 3: Frontend API Service

> **Location**: `C:\Users\A9eel\Desktop\restnest\restnest-react\`

#### Task 3.1: Create Hostaway Service

Create new file: `src/services/hostawayService.ts`

```typescript
// Hostaway API Service for Frontend

interface CalendarDay {
  date: string;
  isAvailable: boolean;
  price: number;
  minimumStay: number;
}

interface BookingRequest {
  listingId: number;
  checkIn: string;
  checkOut: string;
  guests: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
}

interface BookingResponse {
  reservationId: string;
  checkoutUrl: string;
}

// Token cache
let cachedToken: string | null = null;
let tokenExpiry: number = 0;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiry - 300000) {
    return cachedToken;
  }

  const response = await fetch('https://api.hostaway.com/v1/accessTokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: import.meta.env.VITE_HOSTAWAY_CLIENT_ID,
      client_secret: import.meta.env.VITE_HOSTAWAY_CLIENT_SECRET,
      scope: 'general'
    })
  });

  if (!response.ok) throw new Error('Failed to get access token');

  const data = await response.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in * 1000);
  return cachedToken;
}

export async function getCalendar(listingId: number, startDate: string, endDate: string): Promise<CalendarDay[]> {
  const token = await getAccessToken();

  // Fetch availability
  const calendarResponse = await fetch(
    `https://api.hostaway.com/v1/listings/${listingId}/calendar?startDate=${startDate}&endDate=${endDate}`,
    { headers: { 'Authorization': `Bearer ${token}` } }
  );

  // Fetch pricing
  const pricingResponse = await fetch(
    `https://api.hostaway.com/v1/listings/${listingId}/calendarPricing?startDate=${startDate}&endDate=${endDate}`,
    { headers: { 'Authorization': `Bearer ${token}` } }
  );

  if (!calendarResponse.ok || !pricingResponse.ok) {
    throw new Error('Failed to fetch calendar data');
  }

  const calendarData = await calendarResponse.json();
  const pricingData = await pricingResponse.json();

  // Merge availability and pricing data
  const calendar: CalendarDay[] = calendarData.result.map((day: any, index: number) => ({
    date: day.date,
    isAvailable: day.isAvailable === 1,
    price: pricingData.result[index]?.price || 0,
    minimumStay: day.minimumStay || 1
  }));

  return calendar;
}

export async function createBooking(booking: BookingRequest): Promise<BookingResponse> {
  const token = await getAccessToken();

  const response = await fetch('https://api.hostaway.com/v1/reservations', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      listingMapId: booking.listingId,
      channelId: 2001, // Direct booking channel
      source: 'direct',
      guestName: booking.guestName,
      guestEmail: booking.guestEmail,
      guestPhone: booking.guestPhone,
      numberOfGuests: booking.guests,
      arrivalDate: booking.checkIn,
      departureDate: booking.checkOut,
      status: 'pending'
    })
  });

  if (!response.ok) {
    throw new Error('Failed to create reservation');
  }

  const data = await response.json();

  return {
    reservationId: data.result.id,
    checkoutUrl: `https://checkout.hostaway.com/reservation/${data.result.id}`
  };
}
```

---

### Phase 4: Frontend Property Page Updates

> **Location**: `C:\Users\A9eel\Desktop\restnest\restnest-react\`

#### Task 4.1: Update Property Type

**File**: `src/lib/supabase.ts`

```typescript
export interface Property {
  // ... existing fields ...

  // Hostaway Integration
  hostaway_connected?: boolean;
  hostaway_listing_id?: number | null;
}
```

#### Task 4.2: Create HostawayCalendar Component

Create new file: `src/components/HostawayCalendar.tsx`

```tsx
import { useState, useEffect } from 'react';
import { getCalendar, CalendarDay } from '../services/hostawayService';

interface HostawayCalendarProps {
  listingId: number;
  onDateSelect: (checkIn: Date | null, checkOut: Date | null) => void;
}

export default function HostawayCalendar({ listingId, onDateSelect }: HostawayCalendarProps) {
  const [calendar, setCalendar] = useState<CalendarDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedCheckIn, setSelectedCheckIn] = useState<Date | null>(null);
  const [selectedCheckOut, setSelectedCheckOut] = useState<Date | null>(null);

  useEffect(() => {
    const fetchCalendar = async () => {
      try {
        setLoading(true);
        setError(null);

        const startDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
        const endDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 2, 0);

        const data = await getCalendar(
          listingId,
          startDate.toISOString().split('T')[0],
          endDate.toISOString().split('T')[0]
        );

        setCalendar(data);
      } catch (err) {
        setError('Unable to load availability. Please try again.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchCalendar();
  }, [listingId, currentMonth]);

  const handleDateClick = (day: CalendarDay) => {
    if (!day.isAvailable) return;

    const clickedDate = new Date(day.date);

    if (!selectedCheckIn || (selectedCheckIn && selectedCheckOut)) {
      // Start new selection
      setSelectedCheckIn(clickedDate);
      setSelectedCheckOut(null);
      onDateSelect(clickedDate, null);
    } else {
      // Complete selection
      if (clickedDate > selectedCheckIn) {
        setSelectedCheckOut(clickedDate);
        onDateSelect(selectedCheckIn, clickedDate);
      } else {
        setSelectedCheckIn(clickedDate);
        setSelectedCheckOut(null);
        onDateSelect(clickedDate, null);
      }
    }
  };

  // Get minimum price from calendar
  const minPrice = calendar.length > 0
    ? Math.min(...calendar.filter(d => d.isAvailable).map(d => d.price))
    : 0;

  // Get minimum stay requirement
  const minStay = calendar.length > 0
    ? Math.max(...calendar.filter(d => d.isAvailable).map(d => d.minimumStay))
    : 1;

  if (loading) {
    return (
      <div className="animate-pulse bg-gray-100 rounded-lg h-64 flex items-center justify-center">
        <span className="text-gray-500">Loading availability...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
        <p className="text-red-600 mb-4">{error}</p>
        <button
          onClick={() => setCurrentMonth(new Date())}
          className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
        >
          Try Again
        </button>
      </div>
    );
  }

  // Render calendar grid here
  // ... (full calendar rendering implementation)

  return (
    <div className="border rounded-lg p-4">
      {/* Calendar Header */}
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1))}>
          &lt; Prev
        </button>
        <h3 className="font-semibold">
          {currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </h3>
        <button onClick={() => setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1))}>
          Next &gt;
        </button>
      </div>

      {/* Calendar Grid - Implement based on UI spec */}
      <div className="grid grid-cols-7 gap-1">
        {/* Day headers */}
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => (
          <div key={day} className="text-center text-xs font-medium text-gray-500 py-2">
            {day}
          </div>
        ))}

        {/* Calendar days - map through calendar data */}
        {calendar.map((day) => (
          <button
            key={day.date}
            onClick={() => handleDateClick(day)}
            disabled={!day.isAvailable}
            className={`
              p-2 text-center text-sm rounded
              ${day.isAvailable ? 'hover:bg-gold/20 cursor-pointer' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}
              ${selectedCheckIn?.toISOString().split('T')[0] === day.date ? 'bg-gold text-white' : ''}
              ${selectedCheckOut?.toISOString().split('T')[0] === day.date ? 'bg-gold text-white' : ''}
            `}
          >
            {new Date(day.date).getDate()}
          </button>
        ))}
      </div>

      {/* Price & Minimum Stay Info */}
      <div className="mt-4 pt-4 border-t text-sm">
        <p>Price: From <strong>${minPrice}/night</strong></p>
        <p>Minimum Stay: <strong>{minStay} nights</strong></p>
      </div>

      {/* Legend */}
      <div className="mt-4 flex gap-4 text-xs">
        <div className="flex items-center gap-1">
          <span className="w-3 h-3 bg-white border rounded"></span> Available
        </div>
        <div className="flex items-center gap-1">
          <span className="w-3 h-3 bg-gray-200 rounded"></span> Booked
        </div>
        <div className="flex items-center gap-1">
          <span className="w-3 h-3 bg-gold rounded"></span> Selected
        </div>
      </div>
    </div>
  );
}
```

#### Task 4.3: Create HostawayBookingForm Component

Create new file: `src/components/HostawayBookingForm.tsx`

```tsx
import { useState } from 'react';
import { createBooking } from '../services/hostawayService';

interface HostawayBookingFormProps {
  listingId: number;
  propertyTitle: string;
  checkIn: Date | null;
  checkOut: Date | null;
  pricePerNight: number;
  maxGuests: number;
}

export default function HostawayBookingForm({
  listingId,
  propertyTitle,
  checkIn,
  checkOut,
  pricePerNight,
  maxGuests
}: HostawayBookingFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    guests: 1,
    name: '',
    email: '',
    phone: ''
  });

  const nights = checkIn && checkOut
    ? Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24))
    : 0;

  const basePrice = nights * pricePerNight;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!checkIn || !checkOut) {
      setError('Please select check-in and check-out dates');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const result = await createBooking({
        listingId,
        checkIn: checkIn.toISOString().split('T')[0],
        checkOut: checkOut.toISOString().split('T')[0],
        guests: formData.guests,
        guestName: formData.name,
        guestEmail: formData.email,
        guestPhone: formData.phone
      });

      // Redirect to Hostaway checkout
      window.location.href = result.checkoutUrl;

    } catch (err) {
      setError('Unable to complete booking. Please try again or contact us.');
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Date Summary */}
      <div className="bg-gold/10 border border-gold/20 p-4 rounded">
        <div className="grid grid-cols-2 gap-4 mb-2">
          <div>
            <span className="text-xs text-gray-500">Check-In</span>
            <p className="font-medium">
              {checkIn ? checkIn.toLocaleDateString() : 'Select date'}
            </p>
          </div>
          <div>
            <span className="text-xs text-gray-500">Check-Out</span>
            <p className="font-medium">
              {checkOut ? checkOut.toLocaleDateString() : 'Select date'}
            </p>
          </div>
        </div>
        {nights > 0 && (
          <div className="text-sm">
            <strong>{nights} nights</strong> - Base: ${basePrice.toLocaleString()}
          </div>
        )}
      </div>

      {/* Guests */}
      <div>
        <label className="block text-sm font-medium mb-2">
          Number of Guests <span className="text-red-500">*</span>
        </label>
        <select
          value={formData.guests}
          onChange={(e) => setFormData(prev => ({ ...prev, guests: parseInt(e.target.value) }))}
          className="w-full border rounded p-3"
          required
        >
          {Array.from({ length: maxGuests }, (_, i) => i + 1).map(num => (
            <option key={num} value={num}>{num} guest{num > 1 ? 's' : ''}</option>
          ))}
        </select>
      </div>

      {/* Guest Information */}
      <div>
        <label className="block text-sm font-medium mb-2">
          Full Name <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          value={formData.name}
          onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
          className="w-full border rounded p-3"
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Email <span className="text-red-500">*</span>
        </label>
        <input
          type="email"
          value={formData.email}
          onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
          className="w-full border rounded p-3"
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Phone <span className="text-red-500">*</span>
        </label>
        <input
          type="tel"
          value={formData.phone}
          onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
          className="w-full border rounded p-3"
          required
        />
      </div>

      {/* Price Notice */}
      <div className="bg-blue-50 border border-blue-200 p-4 rounded text-sm">
        <p className="font-semibold text-blue-900 mb-1">Base Price: ${basePrice.toLocaleString()}</p>
        <p className="text-blue-700">Cleaning fee and taxes will be calculated at checkout.</p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 p-4 rounded text-red-600 text-sm">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !checkIn || !checkOut}
        className="w-full bg-gold text-white py-4 rounded font-semibold hover:bg-gold/90 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {submitting ? 'Processing...' : 'Proceed to Payment'}
      </button>
    </form>
  );
}
```

#### Task 4.4: Update PropertyPage.tsx

**File**: `src/pages/PropertyPage.tsx`

Update to conditionally show Hostaway components or existing inquiry form:

**1. Import new components** (at top of file):

```typescript
import HostawayCalendar from '../components/HostawayCalendar';
import HostawayBookingForm from '../components/HostawayBookingForm';
```

**2. Add state for Hostaway dates** (with other state declarations):

```typescript
const [hostawayCheckIn, setHostawayCheckIn] = useState<Date | null>(null);
const [hostawayCheckOut, setHostawayCheckOut] = useState<Date | null>(null);
```

**3. Replace booking form section** (around line 386-662):

```tsx
{/* Sidebar - Booking Form */}
<div className="lg:col-span-1">
  <div className="hidden lg:block lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
    <div id="booking-section" className="p-4 md:p-6 border-2 border-dark/10 shadow-lg bg-white">

      {/* Check if Hostaway connected */}
      {property.hostaway_connected && property.hostaway_listing_id ? (
        <>
          {/* Hostaway Calendar & Booking */}
          <div className="mb-4 pb-3 border-b border-dark/10">
            <h3 className="text-2xl font-light mb-2 text-dark">Check Availability & Book</h3>
            <p className="text-dark/60 text-sm">Real-time availability with instant booking.</p>
          </div>

          <HostawayCalendar
            listingId={property.hostaway_listing_id}
            onDateSelect={(checkIn, checkOut) => {
              setHostawayCheckIn(checkIn);
              setHostawayCheckOut(checkOut);
            }}
          />

          <div className="mt-6">
            <HostawayBookingForm
              listingId={property.hostaway_listing_id}
              propertyTitle={property.title}
              checkIn={hostawayCheckIn}
              checkOut={hostawayCheckOut}
              pricePerNight={property.price_per_night}
              maxGuests={property.max_guests}
            />
          </div>
        </>
      ) : (
        <>
          {/* Existing Inquiry Form (unchanged) */}
          {/* ... keep all existing inquiry form code here ... */}
        </>
      )}

    </div>
  </div>
</div>
```

---

### Phase 5: Booking Confirmation Page

#### Task 5.1: Create Confirmation Page

Create new file: `src/pages/BookingConfirmation.tsx`

```tsx
import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import Layout from '../layouts/Layout';
import Header from '../components/Header';
import Footer from '../components/Footer';

export default function BookingConfirmation() {
  const [searchParams] = useSearchParams();
  const reservationId = searchParams.get('reservation');

  return (
    <Layout title="Booking Confirmed | RestNest">
      <Header transparent={false} />

      <div className="container mx-auto px-4 py-20 text-center">
        <div className="max-w-xl mx-auto">
          {/* Success Icon */}
          <div className="w-24 h-24 mx-auto mb-8 bg-green-100 rounded-full flex items-center justify-center">
            <svg className="w-12 h-12 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <h1 className="text-4xl font-light mb-4">Booking Confirmed!</h1>

          <p className="text-lg text-gray-600 mb-8">
            Thank you for your reservation. A confirmation email has been sent to your email address with all the details.
          </p>

          {reservationId && (
            <p className="text-sm text-gray-500 mb-8">
              Reservation ID: <strong>{reservationId}</strong>
            </p>
          )}

          <div className="bg-gold/10 border border-gold/20 rounded-lg p-6 mb-8">
            <h3 className="font-semibold mb-2">What's Next?</h3>
            <ul className="text-sm text-gray-600 text-left space-y-2">
              <li>Check your email for confirmation details</li>
              <li>Review check-in instructions (sent 24 hours before arrival)</li>
              <li>Contact us if you have any questions</li>
            </ul>
          </div>

          <div className="flex gap-4 justify-center">
            <Link
              to="/properties"
              className="px-8 py-3 bg-gold text-white rounded hover:bg-gold/90"
            >
              Browse More Properties
            </Link>
            <Link
              to="/contact"
              className="px-8 py-3 border border-gold text-gold rounded hover:bg-gold hover:text-white"
            >
              Contact Us
            </Link>
          </div>
        </div>
      </div>

      <Footer />
    </Layout>
  );
}
```

#### Task 5.2: Add Route

**File**: `src/App.tsx`

Add the confirmation route:

```tsx
import BookingConfirmation from './pages/BookingConfirmation';

// In routes:
<Route path="/booking/confirmation" element={<BookingConfirmation />} />
```

---

## UI/UX Specifications

### Admin Panel - Property Form (Sidebar)

```
┌─────────────────────────────────────────┐
│ Hostaway Integration                    │
├─────────────────────────────────────────┤
│                                         │
│ [✓] Connect to Hostaway                 │
│                                         │
│ Select Hostaway Listing:                │
│ [▼ Beach House - 123 Ocean Dr, Miami  ] │
│                                         │
│ ℹ️ When connected, this property will   │
│    show real-time availability and      │
│    allow direct bookings.               │
│                                         │
└─────────────────────────────────────────┘
```

### Property Page - Calendar & Booking

```
┌─────────────────────────────────────────────────────────┐
│ Check Availability & Book                                │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  ◀ January 2025 ▶                                       │
│  Su  Mo  Tu  We  Th  Fr  Sa                             │
│      [1] [2] [3] [4] [5] [6]     ■ Available            │
│  [7] [8] [9] ███ ███ ███ [13]   ███ Booked              │
│  [14][15][16][17][18][19][20]   [x] Selected            │
│  [21][22][23][24][25][26][27]                           │
│  [28][29][30][31]                                       │
│                                                          │
│  Price: From $150/night                                 │
│  Minimum Stay: 2 nights                                 │
│                                                          │
├─────────────────────────────────────────────────────────┤
│ Book Your Stay                                           │
│                                                          │
│  Check-in:  [January 15, 2025    ]                      │
│  Check-out: [January 18, 2025    ]                      │
│  Guests:    [2 Adults ▼]                                │
│                                                          │
│  ─────────────────────────────                          │
│  Guest Information                                       │
│                                                          │
│  Name:  [________________]                               │
│  Email: [________________]                               │
│  Phone: [________________]                               │
│                                                          │
│  Base Price: $150 x 3 nights = $450                     │
│  (Cleaning fee and taxes calculated at checkout)        │
│                                                          │
│  [ Proceed to Payment → ]                               │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

### Error States

```
┌─────────────────────────────────────────┐
│ ⚠️ Unable to load availability          │
│                                          │
│ We're having trouble connecting to our  │
│ booking system. Please try again later  │
│ or contact us directly.                 │
│                                          │
│ [Contact Us] [Try Again]                │
└─────────────────────────────────────────┘
```

---

## Data Flow

### Calendar Loading (Real-time)
```
User visits property page
        ↓
Check if property.hostaway_connected === true
        ↓
Fetch calendar from Hostaway API
        ↓
Render HostawayCalendar component
        ↓
User selects dates
```

### Booking Flow
```
User selects dates + fills form
        ↓
Submit to Hostaway API (create reservation)
        ↓
Receive checkout URL
        ↓
Redirect to Hostaway checkout
        ↓
User completes payment
        ↓
Hostaway redirects to /booking/confirmation
        ↓
Show confirmation page
(Hostaway sends confirmation email)
```

---

## Error Handling

| Scenario | User Message | Action |
|----------|--------------|--------|
| Hostaway API timeout | "Unable to load availability. Please try again." | Show retry button |
| Invalid dates selected | "Selected dates are not available." | Highlight unavailable dates |
| Listing not found | "This property is temporarily unavailable for booking." | Show inquiry form fallback |
| Reservation creation failed | "Unable to complete booking. Please try again or contact us." | Show contact info |
| Network error | "Connection error. Please check your internet and try again." | Show retry button |

---

## Testing Checklist

### Admin Panel
- [ ] Checkbox toggles Hostaway section visibility
- [ ] Dropdown loads Hostaway listings successfully
- [ ] Selected listing is saved to database
- [ ] Unchecking checkbox clears listing ID
- [ ] Error shown if Hostaway API fails

### Property Page
- [ ] Calendar loads for Hostaway-connected properties
- [ ] Calendar shows correct availability
- [ ] Calendar shows pricing per night
- [ ] Minimum stay is displayed
- [ ] Non-Hostaway properties show inquiry form only
- [ ] Date selection works correctly
- [ ] Form validation works

### Booking Flow
- [ ] Booking form submits successfully
- [ ] User is redirected to Hostaway checkout
- [ ] After payment, user returns to confirmation page
- [ ] Confirmation page displays correctly
- [ ] Hostaway sends confirmation email

### Error Handling
- [ ] API timeout shows error message
- [ ] Invalid dates show appropriate message
- [ ] Network errors are handled gracefully

---

## Notes for Developer

1. **Token Caching**: Hostaway access tokens expire in 1 hour. Token caching is implemented to avoid requesting new token on every API call.

2. **Rate Limiting**: Hostaway may have rate limits. Consider implementing request throttling if issues arise.

3. **CORS**: API calls from frontend may have CORS issues. For production, consider:
   - Using Supabase Edge Functions as a proxy
   - Or configuring a backend proxy server

4. **Hostaway Dashboard Config**: The return URL after payment must be configured in Hostaway dashboard:
   - Return URL: `https://restnest.ca/booking/confirmation`

5. **Testing**: Use Hostaway sandbox/test mode if available before going live.

6. **Security**: For production deployment, API credentials should NOT be exposed in frontend. Implement Supabase Edge Functions to handle API calls securely.

---

## File Summary

### New Files to Create

| Location | File |
|----------|------|
| Admin | `src/services/hostawayService.ts` |
| Frontend | `src/services/hostawayService.ts` |
| Frontend | `src/components/HostawayCalendar.tsx` |
| Frontend | `src/components/HostawayBookingForm.tsx` |
| Frontend | `src/pages/BookingConfirmation.tsx` |
| Supabase | `supabase/migrations/YYYYMMDD_add_hostaway_fields.sql` |

### Files to Modify

| Location | File | Changes |
|----------|------|---------|
| Admin | `src/components/admin/PropertyForm.tsx` | Add Hostaway section |
| Admin | `src/lib/supabase.ts` | Add Hostaway fields to Property type |
| Frontend | `src/lib/supabase.ts` | Add Hostaway fields to Property type |
| Frontend | `src/pages/PropertyPage.tsx` | Conditional rendering |
| Frontend | `src/App.tsx` | Add confirmation route |

---

**Document Created**: December 2, 2025
**Last Updated**: December 2, 2025
**Status**: Ready for Development
