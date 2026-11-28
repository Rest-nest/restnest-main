import { createClient } from '@supabase/supabase-js';

// Get Supabase credentials from environment variables
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please check .env file.');
}

// Use the actual Supabase URL in all environments
// The frontend (restnest-react) runs on port 5174, but we connect directly to Supabase
const effectiveUrl = supabaseUrl;

// Create and export Supabase client for public access
export const supabase = createClient(effectiveUrl, supabaseAnonKey, {
  auth: {
    persistSession: false, // No auth needed for public frontend
  },
  db: {
    schema: 'public'
  }
});

// Type definitions matching Supabase schema
export interface Location {
  id: string;
  created_at: string;
  updated_at: string;
  name: string;
  slug: string;
  is_active: boolean;
  display_order: number;
  latitude: number | null;
  longitude: number | null;
  description: string | null;
  created_by: string | null;
}

export interface Amenity {
  id: string;
  created_at: string;
  updated_at: string;
  name: string;
  category: string;
  icon: string | null;
  display_order: number;
  is_active: boolean;
}

export interface PropertyAmenity {
  amenity_id: string;
  amenities: Amenity;
}

// Location can be either a string (legacy) or a JSON object with coordinates
export interface PropertyLocation {
  name: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface Property {
  id: string;
  created_at: string;
  updated_at: string;
  title: string;
  slug: string;
  location: string | PropertyLocation | any; // Can be string, JSON object, or JSON string from DB
  price_per_night: number;
  price_type: 'night' | 'month' | 'inquire';
  display_order: number;
  max_guests: number;
  bedrooms: number;
  bathrooms: number;
  square_footage: number;
  overview_content: string | null;
  bedrooms_content: string | null;
  pricing_content: string | null;
  featured_image_url: string | null;
  is_featured: boolean;
  is_extraordinary: boolean;
  hidden: boolean;
  status: string;
  property_images?: PropertyImage[];
  property_amenities?: PropertyAmenity[];
  // Hostaway Integration
  hostaway_connected?: boolean;
  hostaway_listing_id?: number | null;
}

// Helper function to get location details from property
export function getLocationDetails(location: string | PropertyLocation | null | undefined): { name: string; latitude?: number | null; longitude?: number | null } {
  if (!location) {
    return { name: '', latitude: null, longitude: null };
  }

  // If it's already an object (JSON parsed by Supabase)
  if (typeof location === 'object' && location !== null) {
    return {
      name: location.name || '',
      latitude: location.latitude,
      longitude: location.longitude
    };
  }

  // If it's a string, try to parse as JSON first
  if (typeof location === 'string') {
    try {
      const parsed = JSON.parse(location);
      if (parsed && typeof parsed === 'object' && parsed.name) {
        return {
          name: parsed.name,
          latitude: parsed.latitude || null,
          longitude: parsed.longitude || null
        };
      }
    } catch {
      // Not JSON, treat as legacy string format (just the location name)
    }
    // Legacy string format - just the location name
    return { name: location, latitude: null, longitude: null };
  }

  return { name: '', latitude: null, longitude: null };
}

export interface PropertyImage {
  id: string;
  created_at: string;
  property_id: string;
  image_url: string;
  caption: string | null;
  category: string;
  is_featured: boolean;
  order_index: number;
}

// Lightweight property type for home page (only essential fields)
export interface PropertyCard {
  id: string;
  title: string;
  slug: string;
  location: string | PropertyLocation;
  featured_image_url: string | null;
  max_guests: number;
  bedrooms: number;
  bathrooms: number;
  price_per_night: number;
  price_type: 'night' | 'month' | 'inquire';
  is_extraordinary?: boolean;
  is_featured?: boolean;
  display_order: number;
  property_images?: Pick<PropertyImage, 'image_url' | 'order_index'>[];
}

export interface ExperienceImage {
  id: string;
  created_at: string;
  experience_id: string;
  image_url: string;
  caption: string | null;
  order_index: number;
}

export interface Experience {
  id: string;
  created_at: string;
  updated_at: string;
  title: string;
  slug: string;
  category: string | null;
  season: string | null;
  type: string | null;
  short_description: string | null;
  description: string | null;
  duration: string | null;
  group_size: string | null;
  location: string | null;
  difficulty: string | null;
  price: number | null;
  inclusions: string[];
  featured_image_url: string | null;
  is_featured: boolean;
  status: string;
  experience_images?: ExperienceImage[];
}

export interface BlogPost {
  id: string;
  created_at: string;
  updated_at: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string | null;
  author: string;
  author_image?: string | null;
  author_title?: string | null;
  category: string | null;
  tags: string[];
  featured_image_url: string | null;
  publish_date: string;
  is_featured: boolean;
  status: string;
}

export interface Inquiry {
  id?: string;
  created_at?: string;
  type: 'booking' | 'contact';
  name: string;
  email: string;
  phone?: string | null;
  check_in_date?: string | null;
  check_out_date?: string | null;
  guests?: number | null;
  property_id?: string | null;
  subject?: string | null;
  message: string | null;
  status?: string;
}
