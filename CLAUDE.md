# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

RestNest is a luxury vacation rental platform consisting of two React applications sharing a Supabase backend:

- **Admin Dashboard** (root directory): Content management system for properties, amenities, blog posts, experiences, inquiries, and CRM
- **Public Website** (`restnest-react/`): Customer-facing site with property listings, booking, and blog

## Commands

### Admin Dashboard (root)
```bash
npm run dev      # Start development server
npm run build    # TypeScript check + Vite build
npm run lint     # ESLint
npm run preview  # Preview production build
```

### Public Website (restnest-react/)
```bash
npm run dev      # Start development server (with Twilio SMS & API proxies)
npm run build    # TypeScript check + Vite build + sitemap generation + search engine ping
npm run lint     # ESLint
npm run start    # Start Express proxy server (production)
npm run preview  # Preview production build locally
```

## Architecture

### Backend - Supabase
- **Database**: PostgreSQL with Row Level Security (RLS) on all tables
- **Auth**: Supabase authentication for admin access
- **Storage**: Image uploads to bucket named `stoarge` (intentional typo - preserved for compatibility)
- **Real-time**: Postgres change subscriptions available for live updates

### Key Database Tables
- `properties` - Vacation rental properties with Hostaway integration fields
- `property_images` - Property photos with ordering
- `amenities` / `property_amenities` - Amenity catalog with junction table
- `experiences` / `experience_images` - Local activities
- `blog_posts` - Blog content with rich text
- `inquiries` - Booking/contact submissions
- `seo_settings` - Per-entity SEO metadata
- `owners` / `guests` / `bookings` - CRM system

### Data Fetching Pattern
- **Admin**: Custom hooks in `src/hooks/` (useProperties, useAmenities, useOwners, useGuests, useBookings, etc.)
- **Public**: Query functions in `restnest-react/src/lib/queries.ts` with in-memory caching (5-min TTL)
  - Lightweight queries for home page (`getPropertiesForHome`, `getExtraordinaryProperties`)
  - Full queries for detail pages with images, amenities, SEO settings
- Both use Supabase client from respective `src/lib/supabase.ts`

### External Integrations
- **Hostaway API**: Real-time availability calendar and direct booking (OAuth2 with 5-min token cache buffer)
  - Development: Proxied through Vite dev server (`/api/hostaway`)
  - Production: Should use Supabase Edge Functions to protect credentials
- **Google Maps API**: Property location display with custom dark theme (Western Canada bounds)
- **Twilio**: SMS notifications for inquiries (via Vite middleware in development)
- **Mailgun (via Supabase Edge Functions)**: Email notifications

### UI Components
- **Admin**: shadcn/ui components (40+ in `src/components/ui/`), react-hook-form with Zod validation, React Quill for rich text
- **Public**:
  - Animation: GSAP for scroll animations, Swiper for carousels
  - Maps: Google Maps with custom dark luxury theme (#C9A961 gold accents)
  - Images: Multiple optimized image components (LazyImage, ProgressiveImage, OptimizedImage, ResponsiveImage)
  - Tracking: Meta Pixel tracker and page analytics
- **Styling**: Tailwind with custom brand colors (gold: #ac9576, dark: #222933)

### Routing
- **Admin**: Section-based navigation (dashboard, properties, amenities, blog, owners, guests, bookings, etc.)
- **Public**: React Router with direct imports (no lazy loading) and dynamic routes for properties/experiences/blog

### Build & SEO (Public Site)
- **Image optimization**: vite-plugin-imagemin compresses images at build time (JPEG 80%, PNG 80-90%)
- **Code splitting**: Manual chunks for React vendor and UI vendor libraries
- **SEO features**:
  - Dynamic sitemap generation from Supabase data during build
  - IndexNow protocol for instant search engine indexing (Bing/Yandex)
  - Meta Pixel tracking and page view tracking
  - Structured data for properties and blog posts
- **Development proxies**: Vite dev server proxies Supabase (`/rest/v1`) and Hostaway (`/api/hostaway`) to avoid CORS
- **Production**: Express proxy server (`server/proxy.cjs`) handles API proxying

## Environment Variables

Both apps require `.env` files with:
```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_HOSTAWAY_CLIENT_ID=
VITE_HOSTAWAY_CLIENT_SECRET=
```

Admin dashboard also uses (on-demand refresh of the public website's cached pages after property changes):
```
VITE_PUBLIC_SITE_URL=https://restnest.ca
VITE_REVALIDATE_SECRET=   # must match REVALIDATE_SECRET on the Next.js server (restnest-nextjs)
```

Public site also requires:
```
VITE_GOOGLE_MAPS_API_KEY=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=
VITE_FROM_EMAIL=
VITE_TO_EMAIL=
```

## Important Notes

- **Storage bucket name**: `stoarge` (typo preserved - do not "fix")
- **Hostaway token caching**: Tokens cached with 5-minute buffer before expiry
- **Production API proxy**: For production, Hostaway API calls should go through Supabase Edge Functions to protect credentials
- **Apache deployment**: `.htaccess` (in `public/`) handles SPA routing, HTTPS redirects, and API proxying
- **Sitemap generation**: Public site generates sitemap dynamically from Supabase data during build + pings IndexNow
- **Location field format**: Can be string (legacy) or JSON object with name, latitude, longitude
- **RLS policies**: All tables have public read and authenticated write policies
- **Query optimization**: Use lightweight queries for list pages, full queries for detail pages

## Code Style
- Run `prettier --write .` and `npm run lint` after edits
- Prefer functional components with hooks
- Use TypeScript for type safety
- Maximum 300 lines per file where possible
- One component per file in React
