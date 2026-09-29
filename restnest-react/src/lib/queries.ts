import { supabase, type Property, type PropertyCard, type PropertyImage, type Experience, type ExperienceImage, type BlogPost, type Inquiry, getLocationDetails } from './supabase';

// Re-export types from supabase
export type { Property, PropertyCard, PropertyImage, Experience, ExperienceImage, BlogPost };

/**
 * SEO Settings Interface
 */
export interface SEOSetting {
  id?: string;
  entity_type: string; // 'page', 'property', 'blog', 'experience'
  entity_id?: string | null;
  page_path?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
  keywords?: string | null;
  og_title?: string | null;
  og_description?: string | null;
  og_image_url?: string | null;
  canonical_url?: string | null;
  noindex?: boolean;
  nofollow?: boolean;
}

/**
 * Properties Queries
 */

// Fetch all published properties with their images and amenities (excludes hidden properties)
export async function getAllProperties(): Promise<Property[]> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(`
        *,
        property_images (*),
        property_amenities (
          amenity_id,
          amenities (*)
        )
      `)
      .eq('status', 'Published')
      .eq('hidden', false)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching properties:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error('Failed to fetch properties:', error);
    return [];
  }
}

// Lightweight query for home page - only fetches essential data for property cards
export async function getPropertiesForHome(): Promise<PropertyCard[]> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(`
        id,
        title,
        slug,
        location,
        featured_image_url,
        max_guests,
        bedrooms,
        bathrooms,
        price_per_night,
        price_type,
        is_extraordinary,
        display_order,
        property_images (
          image_url,
          order_index
        )
      `)
      .eq('status', 'Published')
      .eq('hidden', false)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching properties for home:', error);
      throw error;
    }

    return (data || []) as PropertyCard[];
  } catch (error) {
    console.error('Failed to fetch properties for home:', error);
    return [];
  }
}

// Extraordinary properties for home page (lightweight)
export async function getExtraordinaryProperties(): Promise<PropertyCard[]> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(`
        id,
        title,
        slug,
        location,
        featured_image_url,
        max_guests,
        bedrooms,
        bathrooms,
        price_per_night,
        price_type,
        is_extraordinary,
        is_featured,
        display_order,
        property_images (
          image_url,
          order_index
        )
      `)
      .eq('status', 'Published')
      .eq('hidden', false)
      .eq('is_extraordinary', true)
      .order('display_order', { ascending: true });

    if (error) {
      console.error('Error fetching extraordinary properties:', error);
      throw error;
    }

    return (data || []) as PropertyCard[];
  } catch (error) {
    console.error('Failed to fetch extraordinary properties:', error);
    return [];
  }
}

// Fetch a single property by slug with images and amenities (allows direct access to hidden properties)
export async function getPropertyBySlug(slug: string): Promise<Property | null> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(`
        *,
        property_images (*),
        property_amenities (
          amenity_id,
          amenities (*)
        )
      `)
      .eq('slug', slug)
      .eq('status', 'Published')
      .single();

    if (error) {
      console.error(`Error fetching property with slug ${slug}:`, error);
      return null;
    }

    return data;
  } catch (error) {
    console.error(`Failed to fetch property with slug ${slug}:`, error);
    return null;
  }
}

// Fetch featured properties with amenities (excludes hidden properties)
export async function getFeaturedProperties(limit: number = 6): Promise<Property[]> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(`
        *,
        property_images (*),
        property_amenities (
          amenity_id,
          amenities (*)
        )
      `)
      .eq('is_featured', true)
      .eq('status', 'Published')
      .eq('hidden', false)
      .order('display_order', { ascending: true })
      .limit(limit);

    if (error) {
      console.error('Error fetching featured properties:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error('Failed to fetch featured properties:', error);
    return [];
  }
}

// Fetch properties by location (excludes hidden properties)
export async function getPropertiesByLocation(location: string): Promise<Property[]> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select(`
        *,
        property_images (*)
      `)
      .eq('location', location)
      .eq('status', 'Published')
      .eq('hidden', false)
      .order('created_at', { ascending: false });

    if (error) {
      console.error(`Error fetching properties for location ${location}:`, error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error(`Failed to fetch properties for location ${location}:`, error);
    return [];
  }
}

// Get unique locations from all properties (excludes hidden properties)
export async function getUniqueLocations(): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from('properties')
      .select('location')
      .eq('status', 'Published')
      .eq('hidden', false);

    if (error) {
      console.error('Error fetching locations:', error);
      return [];
    }

    // Extract unique location names (handles both string and JSON formats)
    const locations = [...new Set(
      data
        .map(p => getLocationDetails(p.location).name)
        .filter(Boolean)
    )];
    return locations.sort();
  } catch (error) {
    console.error('Failed to fetch locations:', error);
    return [];
  }
}

/**
 * Experiences Queries
 */

// Fetch all published experiences
export async function getAllExperiences(): Promise<Experience[]> {
  try {
    const { data, error } = await supabase
      .from('experiences')
      .select('*')
      .eq('status', 'Published')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching experiences:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error('Failed to fetch experiences:', error);
    return [];
  }
}

// Fetch a single experience by slug with gallery images
export async function getExperienceBySlug(slug: string): Promise<Experience | null> {
  try {
    const { data, error } = await supabase
      .from('experiences')
      .select(`
        *,
        experience_images (*)
      `)
      .eq('slug', slug)
      .eq('status', 'Published')
      .single();

    if (error) {
      console.error(`Error fetching experience with slug ${slug}:`, error);
      return null;
    }

    return data;
  } catch (error) {
    console.error(`Failed to fetch experience with slug ${slug}:`, error);
    return null;
  }
}

// Fetch featured experiences
export async function getFeaturedExperiences(limit: number = 6): Promise<Experience[]> {
  try {
    const { data, error } = await supabase
      .from('experiences')
      .select('*')
      .eq('is_featured', true)
      .eq('status', 'Published')
      .limit(limit);

    if (error) {
      console.error('Error fetching featured experiences:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error('Failed to fetch featured experiences:', error);
    return [];
  }
}

// Fetch experiences by category
export async function getExperiencesByCategory(category: string): Promise<Experience[]> {
  try {
    const { data, error } = await supabase
      .from('experiences')
      .select('*')
      .eq('category', category)
      .eq('status', 'Published')
      .order('created_at', { ascending: false });

    if (error) {
      console.error(`Error fetching experiences for category ${category}:`, error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error(`Failed to fetch experiences for category ${category}:`, error);
    return [];
  }
}

// Fetch experiences by season
export async function getExperiencesBySeason(season: string): Promise<Experience[]> {
  try {
    const { data, error } = await supabase
      .from('experiences')
      .select('*')
      .eq('season', season)
      .eq('status', 'Published')
      .order('created_at', { ascending: false });

    if (error) {
      console.error(`Error fetching experiences for season ${season}:`, error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error(`Failed to fetch experiences for season ${season}:`, error);
    return [];
  }
}

/**
 * Blog Posts Queries
 */

// Fetch all published blog posts
export async function getAllBlogPosts(): Promise<BlogPost[]> {
  try {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('status', 'Published')
      .order('publish_date', { ascending: false });

    if (error) {
      console.error('Error fetching blog posts:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error('Failed to fetch blog posts:', error);
    return [];
  }
}

// Fetch a single blog post by slug
export async function getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  try {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('slug', slug)
      .eq('status', 'Published')
      .single();

    if (error) {
      console.error(`Error fetching blog post with slug ${slug}:`, error);
      return null;
    }

    return data;
  } catch (error) {
    console.error(`Failed to fetch blog post with slug ${slug}:`, error);
    return null;
  }
}

// Fetch featured blog posts
export async function getFeaturedBlogPosts(limit: number = 3): Promise<BlogPost[]> {
  try {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('is_featured', true)
      .eq('status', 'Published')
      .order('publish_date', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Error fetching featured blog posts:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error('Failed to fetch featured blog posts:', error);
    return [];
  }
}

// Fetch blog posts by category
export async function getBlogPostsByCategory(category: string): Promise<BlogPost[]> {
  try {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('category', category)
      .eq('status', 'Published')
      .order('publish_date', { ascending: false });

    if (error) {
      console.error(`Error fetching blog posts for category ${category}:`, error);
      throw error;
    }

    return data || [];
  } catch (error) {
    console.error(`Failed to fetch blog posts for category ${category}:`, error);
    return [];
  }
}

/**
 * Inquiries Mutations
 */

// Create a new inquiry (contact or booking)
export async function createInquiry(inquiry: Inquiry): Promise<Inquiry | null> {
  try {
    const { data, error } = await supabase
      .from('inquiries')
      .insert({
        type: inquiry.type,
        name: inquiry.name,
        email: inquiry.email,
        phone: inquiry.phone,
        check_in_date: inquiry.check_in_date,
        check_out_date: inquiry.check_out_date,
        guests: inquiry.guests,
        property_id: inquiry.property_id,
        subject: inquiry.subject,
        message: inquiry.message,
        status: 'inquiry'
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating inquiry:', error);
      throw error;
    }

    return data;
  } catch (error) {
    console.error('Failed to create inquiry:', error);
    return null;
  }
}

/**
 * Amenities Queries
 */

// Fetch all active amenities
export async function getActiveAmenities() {
  try {
    const { data, error } = await supabase
      .from('amenities')
      .select('*')
      .eq('is_active', true)
      .order('category', { ascending: true })
      .order('display_order', { ascending: true});

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error('Failed to fetch amenities:', error);
    return [];
  }
}

// Fetch amenities grouped by category
export async function getAmenitiesByCategory() {
  const amenities = await getActiveAmenities();
  return amenities.reduce((acc: any, amenity: any) => {
    if (!acc[amenity.category]) {
      acc[amenity.category] = [];
    }
    acc[amenity.category].push(amenity);
    return acc;
  }, {});
}

/**
 * Helper Functions
 */

// Get property image URL (fallback to featured image or placeholder)
export function getPropertyImageUrl(property: Property, index: number = 0): string {
  // Try to get from property_images array
  if (property.property_images && property.property_images.length > index) {
    return property.property_images[index].image_url;
  }

  // Fallback to featured image
  if (property.featured_image_url) {
    return property.featured_image_url;
  }

  // Default placeholder
  return 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3&w=800&q=80';
}

// Get property amenities from junction table structure
export function getPropertyAmenities(property: Property): any[] {
  if (property.property_amenities && Array.isArray(property.property_amenities)) {
    return property.property_amenities
      .map((pa: any) => pa.amenities)
      .filter(Boolean);
  }
  return [];
}

// Get all property images
export function getPropertyImages(property: Property): string[] {
  if (property.property_images && property.property_images.length > 0) {
    return property.property_images
      .sort((a: PropertyImage, b: PropertyImage) => a.order_index - b.order_index)
      .map((img: PropertyImage) => img.image_url);
  }

  if (property.featured_image_url) {
    return [property.featured_image_url];
  }

  return ['https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3&w=800&q=80'];
}

// Format price display
export function formatPrice(pricePerNight: number): string {
  return `$${pricePerNight.toLocaleString()} / Night`;
}

// Format date for display
export function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

/**
 * SEO Settings Queries
 */

// Get SEO settings for a static page by path (e.g., '/', '/contact', '/blog')
export async function getSEOByPath(path: string): Promise<SEOSetting | null> {
  try {
    const { data, error } = await supabase
      .from('seo_settings')
      .select('*')
      .eq('entity_type', 'page')
      .eq('page_path', path)
      .maybeSingle();

    if (error) {
      console.error(`[SEO] Error fetching SEO for path ${path}:`, error);
      return null;
    }

    return data;
  } catch (error) {
    console.error(`[SEO] Failed to fetch SEO for path ${path}:`, error);
    return null;
  }
}

// Get SEO settings for a dynamic entity (property/blog/experience)
export async function getSEOByEntity(entityType: string, entityId: string): Promise<SEOSetting | null> {
  try {
    const { data, error } = await supabase
      .from('seo_settings')
      .select('*')
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .maybeSingle();

    if (error) {
      console.error(`Error fetching SEO for ${entityType} ${entityId}:`, error);
      return null;
    }

    return data;
  } catch (error) {
    console.error(`Failed to fetch SEO for ${entityType} ${entityId}:`, error);
    return null;
  }
}
