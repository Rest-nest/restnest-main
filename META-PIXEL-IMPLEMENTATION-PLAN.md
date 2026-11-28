# Meta Pixel Implementation Plan for RestNest

**Pixel ID:** 999732128597768
**Framework:** React with react-router-dom v7
**Date:** February 2025

---

## Context

RestNest is a luxury vacation rental platform in British Columbia with two user funnels:
1. **Guest Funnel:** Property browsing → Inquiry → Hostaway booking redirect
2. **Owner Funnel:** Management services browsing → Appointment request

The current implementation uses react-router-dom with a custom `PageTracker` hook that already tracks page views to Supabase. We need to add Meta Pixel tracking alongside this existing system.

---

## Technical Approach

### Why react-facebook-pixel?
- The app uses standard React Router (not Next.js)
- react-facebook-pixel is the standard package for React-based pixel tracking
- Integrates with React Router's location tracking
- Supports custom events and standard Meta events

### Architecture
```
main.tsx (entry point)
    ↓
App.tsx (Router setup)
    ↓
PageTracker (existing analytics) + PixelProvider (new)
    ↓
Individual Pages (use pixel tracking functions)
```

---

## Phase 1: Foundation Setup (Must Have)

### 1.1 Install Package
```bash
npm install react-facebook-pixel
```

**File:** `restnest-react/package.json`

### 1.2 Create Pixel Utility
**New File:** `src/utils/metaPixel.ts`

```typescript
import ReactPixel from 'react-facebook-pixel';

const PIXEL_ID = '999732128597768';

const advancedMatching = {};
const options = {
  autoConfig: true,
  debug: process.env.NODE_ENV === 'development',
};

// Initialization
export const initPixel = () => {
  ReactPixel.init(PIXEL_ID, advancedMatching, options);
};

// Page View
export const trackPageView = () => {
  ReactPixel.pageView();
};

// Standard Events
export const trackViewContent = (params: any) => {
  ReactPixel.track('ViewContent', params);
};

export const trackSearch = (params: any) => {
  ReactPixel.track('Search', params);
};

export const trackLead = (params: any) => {
  ReactPixel.track('Lead', params);
};

export const trackContact = (params: any) => {
  ReactPixel.track('Contact', params);
};

export const trackSchedule = (params: any) => {
  ReactPixel.track('Schedule', params);
};

// Custom Events
export const trackBookingRedirect = (params: any) => {
  ReactPixel.trackCustom('BookingRedirect', params);
};

export const trackGalleryViewed = (params: any) => {
  ReactPixel.trackCustom('GalleryViewed', params);
};

export const trackDateSelected = (params: any) => {
  ReactPixel.trackCustom('DateSelected', params);
};

// Event ID generator for deduplication
export const generateEventId = () => {
  return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};
```

### 1.3 Initialize Pixel in App.tsx
**File:** `src/App.tsx`

```typescript
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { initPixel, trackPageView } from './utils/metaPixel';

function App() {
  const location = useLocation();

  // Initialize pixel once on mount
  useEffect(() => {
    initPixel();
    trackPageView();
  }, []);

  // Track page views on route changes
  useEffect(() => {
    trackPageView();
  }, [location]);

  return (
    <HelmetProvider>
      <Router>
        <SEOProvider>
          <PageTracker>
            {/* ... existing routes ... */}
          </PageTracker>
        </SEOProvider>
      </Router>
    </HelmetProvider>
  );
}
```

---

## Phase 2: Guest Funnel Events (Must Have)

### 2.1 ViewContent - Property Listing Page
**File:** `src/pages/PropertyPage.tsx`

```typescript
import { useEffect } from 'react';
import { trackViewContent } from '../utils/metaPixel';

export default function PropertyPage() {
  // Track property view
  useEffect(() => {
    if (property) {
      trackViewContent({
        content_name: property.title,
        content_ids: [property.id],
        content_type: 'hotel',
        content_category: property.location, // 'Kelowna' | 'Whistler' | 'Vancouver'
        value: property.price_per_night || 0,
        currency: 'CAD',
      });
    }
  }, [property?.id]);

  // ... rest of component ...
}
```

### 2.2 Lead - Guest Inquiry Form Submission
**File:** `src/pages/PropertyPage.tsx` - `handleBookingSubmit` function

```typescript
import { trackLead, generateEventId } from '../utils/metaPixel';

const handleBookingSubmit = async (formData: BookingFormData) => {
  const eventId = generateEventId();

  try {
    // ... existing submission logic ...

    if (response.success || response.error === null) {
      trackLead({
        content_name: property.title,
        content_category: 'guest_inquiry',
        value: property.price_per_night || 0,
        currency: 'CAD',
        eventID: eventId,
      });
    }
  } catch (error) {
    console.error('Booking submission error:', error);
  }
};
```

### 2.3 BookingRedirect - Hostaway External Booking Click
**File:** `src/components/HostawayBookingForm.tsx`

```typescript
import { trackBookingRedirect } from '../utils/metaPixel';

const handleProceedToPayment = () => {
  trackBookingRedirect({
    content_name: property.title,
    content_ids: [property.id],
    content_category: property.location,
    value: calculatedTotal,
    currency: 'CAD',
    destination_url: result.checkoutUrl,
  });

  // Small delay to ensure pixel fires
  setTimeout(() => {
    window.open(result.checkoutUrl, '_blank');
  }, 300);
};
```

### 2.4 Contact - Phone/Email/WhatsApp Clicks
**File:** `src/pages/Contact.tsx`

```typescript
import { trackContact } from '../utils/metaPixel';

const handlePhoneClick = () => {
  trackContact({
    content_category: 'guest_inquiry',
    content_name: 'phone_call',
  });
  window.location.href = 'tel:+17788584942';
};

const handleEmailClick = () => {
  trackContact({
    content_category: 'guest_inquiry',
    content_name: 'email',
  });
  window.location.href = 'mailto:info@restnest.ca';
};

const handleWhatsAppClick = () => {
  trackContact({
    content_category: 'guest_inquiry',
    content_name: 'whatsapp',
  });
  window.open('https://wa.me/17788584942', '_blank');
};
```

**Also add to:**
- `src/pages/PropertyPage.tsx`: Phone button (line ~941)
- `src/pages/Management.tsx`: Contact buttons
- `src/pages/CollectiveRentals.tsx`: Contact buttons
- `src/components/Footer.tsx`: Contact links
- `src/components/MobileMenu.tsx`: Contact links

---

## Phase 3: Owner Funnel Events (Must Have)

### 3.1 ViewContent - Management Services Page
**File:** `src/pages/Management.tsx`

```typescript
import { useEffect } from 'react';
import { trackViewContent } from '../utils/metaPixel';

export default function Management() {
  useEffect(() => {
    trackViewContent({
      content_name: 'Property Management Services',
      content_category: 'owner',
      content_type: 'service',
    });
  }, []);

  // ... rest of component ...
}
```

### 3.2 Lead - Owner Appointment Request
**File:** `src/pages/Management.tsx` - `handleSubmit` function

```typescript
import { trackLead, generateEventId } from '../utils/metaPixel';

const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  const eventId = generateEventId();

  try {
    const response = await fetch(/* ... existing submission ... */);

    if (response.ok) {
      trackLead({
        content_name: 'Management Inquiry',
        content_category: 'owner_lead',
        eventID: eventId,
      });
    }
  } catch (error) {
    console.error('Submission error:', error);
  }
};
```

**Also add to:**
- `src/pages/CollectiveRentals.tsx`: Collective rentals partnership inquiry

---

## Phase 4: High Value Events (Week 1)

### 4.1 Search - Property Search/Filter
**File:** `src/pages/Properties.tsx` - `handleFilterChange` function

```typescript
import { trackSearch } from '../utils/metaPixel';

const handleFilterChange = (filters: FilterState) => {
  trackSearch({
    search_string: `${filters.location} ${filters.guests} guests`,
    content_category: filters.location,
  });

  // ... existing filter logic ...
};
```

### 4.2 Schedule - Owner Consultation
If consultation booking is separate from inquiry form, add `trackSchedule` event.

---

## Phase 5: Optimization Events (Week 2+)

### 5.1 GalleryViewed - Photo Gallery Engagement
**File:** `src/components/PropertyGallery.tsx`

```typescript
import { useRef, useEffect } from 'react';
import { trackGalleryViewed } from '../utils/metaPixel';

function PropertyGallery({ property, images }) {
  const hasFired = useRef(false);
  const viewCount = useRef(0);

  const handleImageView = () => {
    viewCount.current += 1;

    if (viewCount.current >= 3 && !hasFired.current) {
      hasFired.current = true;
      trackGalleryViewed({
        content_name: property.title,
        content_ids: [property.id],
        content_category: property.location,
        images_viewed: viewCount.current,
      });
    }
  };

  return ( /* gallery JSX with tracking */ );
}
```

### 5.2 DateSelected - Check-in/Check-out Selection
**File:** `src/pages/PropertyPage.tsx` - DatePicker components

```typescript
import { trackDateSelected } from '../utils/metaPixel';

const handleDateChange = (dates: [Date | null, Date | null]) => {
  const [checkIn, checkOut] = dates;

  if (checkIn && checkOut) {
    trackDateSelected({
      content_name: property.title,
      content_ids: [property.id],
      content_category: property.location,
      checkin_date: checkIn.toISOString(),
      checkout_date: checkOut.toISOString(),
    });
  }

  // ... existing date logic ...
};
```

---

## Critical Files to Modify

| Priority | File | Modification |
|----------|------|--------------|
| P1 | `src/utils/metaPixel.ts` | **CREATE** - Pixel utility functions |
| P1 | `src/App.tsx` | Add pixel initialization and page view tracking |
| P1 | `src/pages/PropertyPage.tsx` | Add ViewContent, Lead, Contact events |
| P1 | `src/components/HostawayBookingForm.tsx` | Add BookingRedirect event |
| P1 | `src/pages/Management.tsx` | Add ViewContent, Lead events |
| P1 | `src/pages/Contact.tsx` | Add Contact events for phone/email/WhatsApp |
| P1 | `src/pages/CollectiveRentals.tsx` | Add Lead event |
| P2 | `src/pages/Properties.tsx` | Add Search event |
| P2 | `src/components/Footer.tsx` | Add Contact events |
| P2 | `src/components/MobileMenu.tsx` | Add Contact events |
| P3 | `src/components/PropertyGallery.tsx` | Add GalleryViewed event |

---

## Implementation Order

### Step 1: Foundation
1. Install `react-facebook-pixel`
2. Create `src/utils/metaPixel.ts`
3. Modify `src/App.tsx` for initialization and page views

### Step 2: Guest Funnel (Must Have)
4. Add ViewContent to `PropertyPage.tsx`
5. Add Lead to `PropertyPage.tsx` handleBookingSubmit
6. Add BookingRedirect to `HostawayBookingForm.tsx`
7. Add Contact events to `Contact.tsx`

### Step 3: Owner Funnel (Must Have)
8. Add ViewContent to `Management.tsx`
9. Add Lead to `Management.tsx` and `CollectiveRentals.tsx`

### Step 4: High Value
10. Add Search to `Properties.tsx`
11. Add Contact events to remaining components (Footer, MobileMenu)

### Step 5: Optimization
12. Add GalleryViewed to `PropertyGallery.tsx`
13. Add DateSelected to `PropertyPage.tsx`

---

## Testing & Verification

### Testing Checklist
- [ ] Install Meta Pixel Helper Chrome extension
- [ ] Verify PageView fires on all pages
- [ ] Verify ViewContent on property listing with correct parameters
- [ ] Verify Lead fires on inquiry submission (content_category: guest_inquiry)
- [ ] Verify BookingRedirect fires before Hostaway redirect
- [ ] Verify Lead on owner form (content_category: owner_lead)
- [ ] Verify no duplicate events (check console in dev mode)
- [ ] Verify debug mode works (events show in console)

### Test Events in Meta Events Manager
1. Go to Events Manager → Test Events
2. Enter `restnest.ca` as test URL
3. Perform each tracked action
4. Confirm events appear with correct parameters

---

## Environment Variables (Optional)

For production, consider adding environment variable for pixel ID:

**File:** `.env`
```
VITE_META_PIXEL_ID=999732128597768
```

**File:** `src/utils/metaPixel.ts`
```typescript
const PIXEL_ID = import.meta.env.VITE_META_PIXEL_ID || '999732128597768';
```

---

## Next Steps (CAPI)

After browser pixel is verified working, implement Conversions API (CAPI) for server-side tracking:
- Add event deduplication with eventID
- Create Supabase Edge Function for CAPI events
- Send matching events from server on form submissions

This ensures 95%+ event capture rate despite ad blockers and browser restrictions.
