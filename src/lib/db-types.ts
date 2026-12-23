// Domain row types shared by the SPA and the D1 bridge.
// Restored from git history (commit 054a40c) during the D1 migration.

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

export interface OwnerDocument {
  name: string;
  url: string;
  uploaded_at: string;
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
  booking_property_title?: string;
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
  hostaway_reservation_id?: number;
  // Added for the guest-portal Hostaway column: RestNestHQ/restnest 22df1a2 reads booking.hostaway_status
  // in GuestPortalOperations.tsx:196. Their tree declares it on Booking in src/lib/supabase.ts, where this
  // lineage keeps the shared types, so the field is declared here. Optional: older /api/admin/bookings
  // payloads omit it, and GuestPortalOperations falls back to 'Unknown channel' when it is absent.
  hostaway_status?: string | null;
  managed_by_hostaway?: boolean;
  guest?: Guest;
  property?: Property;
}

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

