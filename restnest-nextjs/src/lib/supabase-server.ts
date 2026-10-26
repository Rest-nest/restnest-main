import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

/**
 * Create a Supabase client for use in Server Components and Server Actions
 * This client does not persist session and is safe for server-side use
 */
export const createServerClient = () => {
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

/**
 * Type definitions matching Supabase schema
 * These will be expanded as we migrate more functionality
 */

export interface Location {
  name: string
  latitude: number
  longitude: number
}

export interface Amenity {
  id: string
  created_at: string
  updated_at: string
  name: string
  category: string
  icon: string | null
  display_order: number
  is_active: boolean
}

export interface PropertyImage {
  id: string
  created_at: string
  updated_at: string
  property_id: string
  image_url: string
  alt_text?: string
  order_index: number
  category?: string | null
  is_featured?: boolean
}

export interface PropertyImageCategoryConfig {
  id: string
  slug: string
  name: string
  display_order: number
  max_images: number
}

export interface SleepRoom {
  id?: string
  image_url: string
  title: string
  description: string
}

export interface PropertyAmenity {
  property_id: string
  amenity_id: string
  amenities: Amenity
}

export interface Property {
  id: string
  created_at: string
  updated_at: string
  title: string
  slug: string
  location: string | Location
  description: string
  max_guests: number
  bedrooms: number
  bathrooms: number
  price_per_night: number | null
  price_type: 'night' | 'week' | 'month' | 'inquire'
  featured_image_url: string
  image_category_config?: PropertyImageCategoryConfig[] | null
  where_youll_sleep?: SleepRoom[] | null
  status: 'Draft' | 'Published'
  hidden: boolean
  is_password_protected?: boolean
  display_order: number
  is_extraordinary?: boolean
  is_featured?: boolean
  hostaway_connected?: boolean
  hostaway_listing_id?: number | null
  square_footage?: number | null
  overview_content?: string | null
  bedrooms_content?: string | null
  pricing_content?: string | null
  license_number?: string | null
  property_images?: PropertyImage[]
  property_amenities?: PropertyAmenity[]
}

export interface ExperienceImage {
  id: string
  created_at: string
  updated_at: string
  experience_id: string
  image_url: string
  alt_text?: string
  order_index: number
}

export interface Experience {
  id: string
  created_at: string
  updated_at: string
  title: string
  slug: string
  description: string
  short_description?: string
  category: string
  season?: string
  price?: number
  price_type?: 'person' | 'group' | 'inquire'
  duration?: string
  featured_image_url: string
  status: 'Draft' | 'Published'
  display_order: number
  experience_images?: ExperienceImage[]
}

export interface BlogPost {
  id: string
  created_at: string
  updated_at: string
  title: string
  slug: string
  excerpt: string
  content: string
  author?: string
  featured_image_url: string
  status: 'Draft' | 'Published'
  published_at?: string
  category?: string
  display_order?: number
}

/**
 * Helper function to get location details from property location field
 * Handles both string and Location object formats
 * Location format: {"name":"Kelowna","latitude":49.9400555,"longitude":-119.4645897}
 */
export function getLocationDetails(location: string | Location | undefined): Location {
  if (!location) {
    return { name: 'Location TBD', latitude: 0, longitude: 0 }
  }

  // If it's a string, try to parse it as JSON first
  if (typeof location === 'string') {
    // Try to parse as JSON
    try {
      const parsed = JSON.parse(location)
      if (parsed.name && typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
        return parsed
      }
    } catch {
      // If parsing fails, treat the string as a plain location name
      return { name: location, latitude: 0, longitude: 0 }
    }
  }

  // If it's already a Location object, return it
  if (typeof location === 'object' && location.name && typeof location.latitude === 'number' && typeof location.longitude === 'number') {
    return location
  }

  return { name: 'Location TBD', latitude: 0, longitude: 0 }
}
