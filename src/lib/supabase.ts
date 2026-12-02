import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

function missingSupabaseClient(): ReturnType<typeof createClient> {
  const message =
    'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or migrate this feature to the RestNest Worker API.';
  return new Proxy({}, {
    get() {
      throw new Error(message);
    },
  }) as ReturnType<typeof createClient>;
}

// Worker-backed admin mode can run without Supabase. Unmigrated features fail
// with a clear message instead of crashing the whole bundle at import time.
export const supabase = supabaseConfigured
  ? createClient(supabaseUrl as string, supabaseAnonKey as string)
  : missingSupabaseClient();

// Location can be either a string (legacy) or a JSON object with coordinates
export interface PropertyLocation {
  name: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface SleepRoom {
  id?: string;
  image_url: string;
  title: string;
  description: string;
}

// Owner document type for CRM
export interface OwnerDocument {
  name: string;
  url: string;
  uploaded_at: string;
}

// Helper function to get location details from property
export function getLocationDetails(location: string | PropertyLocation | any | null | undefined): { name: string; latitude?: number | null; longitude?: number | null } {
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

// Owner Document type
export interface OwnerDocument {
  name: string;
  url: string;
  uploaded_at: string;
}

// Database types
export interface Property {
  id: string;
  created_at: string;
  updated_at: string;
  title: string;
  slug: string;
  location: string | PropertyLocation | any; // Can be string, JSON object, or JSON string from DB
  price_per_night: number;
  price_type: 'night' | 'month' | 'inquire';
  price_range?: 'economy' | 'standard' | 'premium' | 'luxury';
  display_order: number;
  max_guests: number;
  bedrooms: number;
  bathrooms: number;
  square_footage: number;
  amenities: string[];
  overview_content: string | null;
  bedrooms_content: string | null;
  pricing_content: string | null;
  license_number?: string | null;
  featured_image_url: string | null;
  image_category_config?: PropertyImageCategoryConfig[] | null;
  where_youll_sleep?: SleepRoom[] | null;
  is_featured: boolean;
  is_extraordinary: boolean;
  hidden: boolean;
  is_password_protected?: boolean;
  status: string;
  property_images?: PropertyImage[];
  // Hostaway Integration
  hostaway_connected?: boolean;
  hostaway_listing_id?: number | null;
  // Owner Information
  owner_name?: string | null;
  owner_email?: string | null;
  owner_phone?: string | null;
  owner_documents?: OwnerDocument[];
  // Address Information
  street_address?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
  pid?: string | null;
  // Additional properties for owner relationships
  ownership_type?: string;
}

export interface PropertyImage {
  id: string;
  created_at: string;
  property_id: string;
  image_url: string;
  caption: string | null;
  category: string | null;
  is_featured: boolean;
  order_index: number;
}

export interface PropertyImageCategoryConfig {
  id: string;
  slug: string;
  name: string;
  display_order: number;
  max_images: number;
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
  category: string | null;
  tags: string[];
  featured_image_url: string | null;
  publish_date: string;
  is_featured: boolean;
  status: string;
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

export interface Inquiry {
  id?: string;
  created_at?: string;
  type: 'booking' | 'contact';
  name: string;
  email: string;
  status?: string;
  phone?: string | null;
  check_in_date?: string | null;
  check_out_date?: string | null;
  guests?: number | null;
  property_id?: string | null;
  subject?: string | null;
  message: string | null;
  properties?: {
    title: string;
  };
}

export interface SEOSetting {
  id: string;
  created_at: string;
  updated_at: string;
  entity_type: string;
  entity_id: string | null;
  page_path: string | null;
  meta_title: string | null;
  meta_description: string | null;
  keywords: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  canonical_url: string | null;
  noindex: boolean;
  nofollow: boolean;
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

export interface DashboardStats {
  monthlyBookings: number;
  bookingsGrowth: number;
}

// ============================================
// CRM TYPE DEFINITIONS
// ============================================

// Owner Types
export interface Owner {
  id: string;
  created_at: string;
  updated_at: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  mailing_address?: string;
  city?: string;
  province_state?: string;
  country?: string;
  postal_code?: string;
  pid?: string; // Property ID
  property_type?: 'waterfront' | 'with_pool' | 'apartment';
  company_name?: string;
  tax_id?: string;
  status: 'prospect' | 'in_discussion' | 'signed' | 'live' | 'paused' | 'terminated';
  listed_with_restnest: boolean;
  date_added: string;
  last_contact_date?: string;
  next_follow_up?: string;
  payment_method?: string;
  bank_account?: string;
  routing_number?: string;
  notes?: string;
  documents?: OwnerDocument[]; // Array of uploaded documents
  created_by?: string;
  properties?: Property[];
  property_count?: number;
}

export interface OwnerProperty {
  id: string;
  created_at: string;
  updated_at: string;
  owner_id: string;
  property_id: string;
  ownership_type: 'owner' | 'co_owner' | 'manager';
  ownership_percentage?: number;
  commission_rate?: number;
  ownership_start_date?: string;
  ownership_end_date?: string;
  is_active: boolean;
}

// Guest Types
export interface Guest {
  id: string;
  created_at: string;
  updated_at: string;
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  province_state?: string;
  postal_code?: string;
  country?: string;
  travel_type?: 'family' | 'couples' | 'business' | 'solo' | 'group';
  desired_features?: string[];
  budget_range?: number;
  preferred_location?: string;
  is_vip: boolean;
  vip_level?: 'bronze' | 'silver' | 'gold' | 'platinum';
  email_marketing_consent: boolean;
  sms_marketing_consent: boolean;
  notes?: string;
  tags?: string[];
  repeat_guest: boolean;
  guest_rating?: number;
  damage_history: boolean;
  party_risk?: 'low' | 'medium' | 'high';
  source?: string;
  source_details?: string;
  is_active: boolean;
  booked: boolean;
  booking_channel?: string;
  created_by?: string;
}

// Booking Types
export interface Booking {
  id: string;
  created_at: string;
  updated_at: string;
  guest_id?: string;
  property_id: string;
  inquiry_id?: string;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  guests_adults: number;
  guests_children: number;
  guests_pets: number;
  base_price?: number;
  nightly_rate?: number;
  cleaning_fee?: number;
  taxes?: number;
  total_price?: number;
  currency: string;
  payment_status: 'pending' | 'partial' | 'paid' | 'refunded';
  payment_method?: string;
  payment_date?: string;
  deposit_amount?: number;
  deposit_paid: boolean;
  payout_amount?: number;
  status: 'tentative' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'lost';
  confirmation_code?: string;
  platform?: string;
  is_cancelled: boolean;
  cancellation_date?: string;
  cancellation_reason?: string;
  refund_amount?: number;
  special_requests?: string;
  reason_lost?: string;
  actual_check_in?: string;
  actual_check_out?: string;
  guest_rating?: number;
  guest_review?: string;
  created_by?: string;
  guest?: Guest;
  property?: Property;
}

// Guest Interest Types (Re-Engagement)
export interface GuestInterest {
  id: string;
  created_at: string;
  updated_at: string;
  guest_id: string;
  desired_city: string;
  min_bedrooms: number;
  desired_amenities?: string[];
  budget_range?: number;
  date_range_start?: string;
  date_range_end?: string;
  flexible_dates: boolean;
  num_guests: number;
  num_children: number;
  num_pets: number;
  special_requirements?: string;
  status: 'active' | 'fulfilled' | 'archived';
  fulfilled_by_property_id?: string;
  fulfilled_date?: string;
  inquiry_id?: string;
  created_by?: string;
}

// Activity Types
export interface Activity {
  id: string;
  created_at: string;
  entity_type: 'guest' | 'owner' | 'booking' | 'inquiry' | 'property';
  entity_id: string;
  activity_type: 'email_sent' | 'call_made' | 'note_added' | 'status_changed' | 'property_viewed' | 'booking_made' | 'meeting_scheduled';
  activity_date: string;
  subject?: string;
  description?: string;
  notes?: string;
  direction?: 'inbound' | 'outbound' | 'internal';
  duration_minutes?: number;
  created_by?: string;
  is_follow_up_required: boolean;
  follow_up_date?: string;
  is_completed: boolean;
  completed_at?: string;
  attachments?: string[];
}
