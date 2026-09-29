# RestNest - Supabase Setup Guide

This guide documents the RestNest application's Supabase configuration for future reference.

## Overview

RestNest is a luxury vacation rental property management platform using:
- **Frontend**: React 18 + Vite (Admin Dashboard) + React (Public Website in `restnest-react/`)
- **Backend**: Supabase (PostgreSQL + Auth + Storage)
- **Styling**: Tailwind CSS + shadcn/ui

---

## Supabase Configuration

### Environment Variables

Create a `.env` file with:

```env
VITE_SUPABASE_URL=https://supabase.restnest.ca
VITE_SUPABASE_ANON_KEY=your-anon-key-here
```

### Supabase Client

Located in `src/lib/supabase.ts`:

```typescript
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
```

---

## Database Schema

### Core Tables

#### `properties`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| title | TEXT | Property name |
| slug | TEXT | URL-friendly identifier |
| location | TEXT | Property location |
| price_per_night | NUMERIC | Nightly rate |
| price_type | TEXT | 'night' or 'month' |
| max_guests | INTEGER | Maximum occupancy |
| bedrooms | NUMERIC | Number of bedrooms |
| bathrooms | NUMERIC | Number of bathrooms |
| overview_content | TEXT | HTML content |
| bedrooms_content | TEXT | HTML content |
| pricing_content | TEXT | HTML content |
| featured_image_url | TEXT | Main image URL |
| is_featured | BOOLEAN | Featured flag |
| is_extraordinary | BOOLEAN | Premium property flag |
| hidden | BOOLEAN | Visibility toggle |
| status | TEXT | 'Draft' or 'Published' |
| display_order | INTEGER | Sort order |

#### `property_images`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| property_id | UUID | FK to properties |
| image_url | TEXT | Supabase Storage URL |
| caption | TEXT | Image caption |
| category | TEXT | Image category |
| is_featured | BOOLEAN | Featured image flag |
| order_index | INTEGER | Display order |

#### `amenities`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| name | TEXT | Amenity name (unique) |
| category | TEXT | Category grouping |
| icon | TEXT | Icon identifier |
| display_order | INTEGER | Sort order |
| is_active | BOOLEAN | Active flag |

#### `property_amenities` (Junction Table)
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| property_id | UUID | FK to properties |
| amenity_id | UUID | FK to amenities |

#### `experiences`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| title | TEXT | Experience name |
| slug | TEXT | URL-friendly identifier |
| category | TEXT | Category |
| season | TEXT | Seasonal availability |
| description | TEXT | HTML content |
| duration | TEXT | Time duration |
| price | NUMERIC | Price |
| featured_image_url | TEXT | Main image |
| is_featured | BOOLEAN | Featured flag |
| status | TEXT | Publication status |

#### `experience_images`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| experience_id | UUID | FK to experiences |
| image_url | TEXT | Supabase Storage URL |
| caption | TEXT | Image caption |
| is_featured | BOOLEAN | Featured flag |
| order_index | INTEGER | Display order |

#### `blog_posts`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| title | TEXT | Post title |
| slug | TEXT | URL-friendly identifier |
| excerpt | TEXT | Short summary |
| content | TEXT | HTML content |
| author | TEXT | Author name |
| category | TEXT | Post category |
| tags | TEXT[] | Array of tags |
| featured_image_url | TEXT | Main image |
| publish_date | TIMESTAMP | Publication date |
| is_featured | BOOLEAN | Featured flag |
| status | TEXT | Publication status |

#### `inquiries`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| type | TEXT | 'booking' or 'contact' |
| name | TEXT | Customer name |
| email | TEXT | Customer email |
| phone | TEXT | Phone number |
| message | TEXT | Inquiry message |
| property_id | UUID | FK to properties (optional) |
| check_in_date | DATE | Booking start |
| check_out_date | DATE | Booking end |
| guests | INTEGER | Number of guests |
| status | TEXT | Inquiry status |

#### `seo_settings`
| Column | Type | Description |
|--------|------|-------------|
| id | UUID | Primary key |
| entity_type | TEXT | 'property', 'experience', 'blog', 'page' |
| entity_id | UUID | Related entity ID |
| page_path | TEXT | URL path |
| meta_title | TEXT | SEO title |
| meta_description | TEXT | SEO description |
| keywords | TEXT | SEO keywords |
| og_title | TEXT | Open Graph title |
| og_description | TEXT | Open Graph description |
| og_image_url | TEXT | Open Graph image |

---

## Supabase Storage

### Bucket: `stoarge`

> Note: Bucket name has a typo ("stoarge" instead of "storage") - kept for compatibility.

#### Structure:
```
stoarge/
├── properties/
│   ├── {property-slug}/
│   │   ├── image-1.jpg
│   │   ├── image-2.webp
│   │   └── ...
├── experiences/
│   ├── {experience-slug}/
│   │   └── ...
├── blog/
│   └── ...
└── pages/
    ├── journey-hero.jpg
    └── journey-cta.jpg
```

#### URL Format:
```
https://supabase.restnest.ca/storage/v1/object/public/stoarge/{path}
```

---

## Row Level Security (RLS)

All tables have RLS enabled with these policies:

### Public Read Access
```sql
CREATE POLICY "Public can read published content"
ON properties FOR SELECT
USING (status = 'Published' AND hidden = false);
```

### Authenticated Write Access
```sql
CREATE POLICY "Authenticated users can manage content"
ON properties FOR ALL
USING (auth.role() = 'authenticated');
```

### Public Insert for Inquiries
```sql
CREATE POLICY "Public can submit inquiries"
ON inquiries FOR INSERT
WITH CHECK (true);
```

---

## Data Fetching Hooks

Located in `src/hooks/`:

| Hook | Purpose |
|------|---------|
| `useProperties()` | Fetch all properties with images |
| `useAmenities()` | Fetch all active amenities |
| `useBlogPosts()` | Fetch all blog posts |
| `useExperiences()` | Fetch all experiences |
| `useInquiries()` | Fetch inquiry submissions |
| `useSEOSettings()` | Fetch SEO metadata |
| `useDashboardStats()` | Fetch admin dashboard statistics |

### Example Usage:
```typescript
import { useProperties } from '@/hooks/useProperties';

function PropertiesList() {
  const { properties, loading, error } = useProperties();

  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error: {error}</div>;

  return (
    <div>
      {properties.map(property => (
        <PropertyCard key={property.id} property={property} />
      ))}
    </div>
  );
}
```

---

## Querying with Relationships

### Get Properties with Amenities:
```typescript
const { data } = await supabase
  .from('properties')
  .select(`
    *,
    property_images(*),
    property_amenities(
      amenity:amenities(id, name, category)
    )
  `)
  .eq('status', 'Published')
  .order('display_order');
```

### Get Property by Slug:
```typescript
const { data } = await supabase
  .from('properties')
  .select(`
    *,
    property_images(*)
  `)
  .eq('slug', slug)
  .single();
```

---

## Real-Time Subscriptions

```typescript
const subscription = supabase
  .channel('properties_changes')
  .on('postgres_changes',
    { event: '*', schema: 'public', table: 'properties' },
    (payload) => {
      console.log('Change received:', payload);
      refetchProperties();
    }
  )
  .subscribe();

// Cleanup
return () => {
  subscription.unsubscribe();
};
```

---

## Image Upload

```typescript
async function uploadImage(file: File, path: string) {
  const { data, error } = await supabase.storage
    .from('stoarge')
    .upload(path, file, {
      contentType: file.type,
      upsert: true
    });

  if (error) throw error;

  return `https://supabase.restnest.ca/storage/v1/object/public/stoarge/${path}`;
}
```

---

## Project Structure

```
restnest/
├── src/                      # Admin Dashboard (React + Vite)
│   ├── components/
│   │   ├── admin/           # Admin panel components
│   │   ├── auth/            # Authentication components
│   │   └── ui/              # shadcn/ui components
│   ├── hooks/               # Data fetching hooks
│   ├── lib/
│   │   ├── supabase.ts      # Supabase client
│   │   └── utils.ts         # Utilities
│   ├── App.tsx
│   └── main.tsx
│
├── restnest-react/           # Public Website (React + Vite)
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── hooks/
│   │   └── lib/
│   └── package.json
│
├── supabase/
│   └── migrations/          # Database migrations
│
├── .env.example             # Environment template
├── package.json
└── vite.config.ts
```

---

## Useful Commands

```bash
# Install dependencies
npm install

# Run admin dashboard (dev)
npm run dev

# Build for production
npm run build

# Run public website (dev)
cd restnest-react && npm run dev
```

---

## Migration History

The application was migrated from Sanity CMS to Supabase in 2024-2025:

1. **Data Migration**: All content exported from Sanity and imported to Supabase
2. **Image Migration**: All images moved from Sanity CDN to Supabase Storage
3. **Schema Normalization**: Amenities converted from TEXT[] to junction table
4. **Rich Text**: Portable Text converted to HTML for React Quill editing

All Sanity-related code and dependencies have been removed.

---

## Support

For issues or questions about the Supabase setup, refer to:
- [Supabase Documentation](https://supabase.com/docs)
- [Supabase JavaScript Client](https://supabase.com/docs/reference/javascript)
