'use server'

import { createServerClient, type Property, type Experience, type BlogPost } from '@/lib/supabase-server'
import { fetchPropertiesFromApi, fetchPropertyBySlugFromApi, fetchExperiencesFromApi, fetchExperienceBySlugFromApi, fetchBlogPostsFromApi, fetchBlogPostBySlugFromApi, restnestApiEnabled } from '@/lib/restnest-api'
import { revalidatePath } from 'next/cache'

// ============================================
// PROPERTY QUERIES
// ============================================

/**
 * Fetch all published properties with images and amenities
 */
export async function getAllProperties(): Promise<Property[]> {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchPropertiesFromApi(100, 0)
      return rows.filter((row: any) => row?.status === 'Published' && row?.hidden !== true) as Property[]
    } catch (error) {
      console.error('Error fetching properties from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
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
    .order('display_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error fetching properties:', error)
    return []
  }

  return data || []
}
export async function getPropertiesForHome() {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchPropertiesFromApi(100, 0)
      return rows.filter((row: any) => row?.status === 'Published' && row?.hidden !== true)
    } catch (error) {
      console.error('Error fetching properties for home from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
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
    .order('display_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error fetching properties for home:', error)
    return []
  }

  return data || []
}

/**
 * Fetch extraordinary properties for home page
 */
export async function getExtraordinaryProperties() {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchPropertiesFromApi(100, 0)
      return rows.filter((row: any) => row?.status === 'Published' && row?.hidden !== true && row?.is_extraordinary === true)
    } catch (error) {
      console.error('Error fetching extraordinary properties from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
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
    .order('display_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error fetching extraordinary properties:', error)
    return []
  }

  return data || []
}

/**
 * Fetch a single property by slug with full details
 */
export async function getPropertyBySlug(slug: string): Promise<Property | null> {
  if (restnestApiEnabled()) {
    try {
      const row = await fetchPropertyBySlugFromApi(slug)
      if (!row) return null
      if ((row as any).status && (row as any).status !== 'Published') return null
      return row as Property
    } catch (error) {
      console.error('Error fetching property by slug from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('properties')
    .select(`
      *,
      image_category_config,
      property_images (*),
      property_amenities (
        amenity_id,
        amenities (*)
      )
    `)
    .eq('slug', slug)
    .eq('status', 'Published')
    .single()

  if (error) {
    console.error('Error fetching property by slug:', error)
    return null
  }

  return data
}

/**
 * Fetch featured/related properties
 */
export async function getFeaturedProperties(limit = 3): Promise<Property[]> {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchPropertiesFromApi(limit, 0)
      return rows.filter((row: any) => row?.status === 'Published' && row?.hidden !== true).slice(0, limit) as Property[]
    } catch (error) {
      console.error('Error fetching featured properties from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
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
    .order('display_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('Error fetching featured properties:', error)
    return []
  }

  return data || []
}

// ============================================
// EXPERIENCE QUERIES
// ============================================

/**
 * Fetch all published experiences
 */
export async function getAllExperiences(): Promise<Experience[]> {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchExperiencesFromApi(100, 0)
      return rows.filter((row: any) => row?.status === 'Published') as Experience[]
    } catch (error) {
      console.error('Error fetching experiences from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('experiences')
    .select(`
      *,
      experience_images (*)
    `)
    .eq('status', 'Published')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error fetching experiences:', error)
    return []
  }

  return data || []
}

/**
 * Fetch a single experience by slug
 */
export async function getExperienceBySlug(slug: string): Promise<Experience | null> {
  if (restnestApiEnabled()) {
    try {
      const row = await fetchExperienceBySlugFromApi(slug)
      if (!row) return null
      if ((row as any).status && (row as any).status !== 'Published') return null
      return row as Experience
    } catch (error) {
      console.error('Error fetching experience by slug from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('experiences')
    .select(`
      *,
      experience_images (*)
    `)
    .eq('slug', slug)
    .eq('status', 'Published')
    .single()

  if (error) {
    console.error('Error fetching experience by slug:', error)
    return null
  }

  return data
}

/**
 * Fetch featured experiences
 */
export async function getFeaturedExperiences(limit = 3): Promise<Experience[]> {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchExperiencesFromApi(limit, 0)
      return rows.filter((row: any) => row?.status === 'Published').slice(0, limit) as Experience[]
    } catch (error) {
      console.error('Error fetching featured experiences from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('experiences')
    .select(`
      *,
      experience_images (*)
    `)
    .eq('status', 'Published')
    .order('display_order', { ascending: true })
    .limit(limit)

  if (error) {
    console.error('Error fetching featured experiences:', error)
    return []
  }

  return data || []
}

// ============================================
// BLOG QUERIES
// ============================================

/**
 * Fetch all published blog posts
 */
export async function getAllBlogPosts(): Promise<BlogPost[]> {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchBlogPostsFromApi(100, 0)
      return rows.filter((row: any) => row?.status === 'Published') as BlogPost[]
    } catch (error) {
      console.error('Error fetching blog posts from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('blog_posts')
    .select('*')
    .eq('status', 'Published')
    .order('publish_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Error fetching blog posts:', error)
    return []
  }

  return data || []
}

/**
 * Fetch a single blog post by slug
 */
export async function getBlogPostBySlug(slug: string): Promise<BlogPost | null> {
  if (restnestApiEnabled()) {
    try {
      const row = await fetchBlogPostBySlugFromApi(slug)
      if (!row) return null
      if ((row as any).status && (row as any).status !== 'Published') return null
      return row as BlogPost
    } catch (error) {
      console.error('Error fetching blog post by slug from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('blog_posts')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'Published')
    .single()

  if (error) {
    console.error('Error fetching blog post by slug:', error)
    return null
  }

  return data
}

/**
 * Fetch featured blog posts
 */
export async function getFeaturedBlogPosts(limit = 3): Promise<BlogPost[]> {
  if (restnestApiEnabled()) {
    try {
      const rows = await fetchBlogPostsFromApi(limit, 0)
      return rows.filter((row: any) => row?.status === 'Published').slice(0, limit) as BlogPost[]
    } catch (error) {
      console.error('Error fetching featured blog posts from RestNest API:', error)
    }
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('blog_posts')
    .select('*')
    .eq('status', 'Published')
    .order('published_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('Error fetching featured blog posts:', error)
    return []
  }

  return data || []
}

// ============================================
// SEO QUERIES
// ============================================

export interface SEOSetting {
  id?: string
  entity_type: string
  entity_id?: string | null
  page_path?: string | null
  meta_title?: string | null
  meta_description?: string | null
  keywords?: string | null
  og_title?: string | null
  og_description?: string | null
  og_image_url?: string | null
  canonical_url?: string | null
  noindex?: boolean
  nofollow?: boolean
}

/**
 * Fetch SEO settings by entity type and ID
 */
export async function getSEOByEntity(entityType: string, entityId: string): Promise<SEOSetting | null> {
  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('seo_settings')
    .select('*')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .single()

  if (error) {
    // SEO settings might not exist for all entities, this is okay
    return null
  }

  return data
}

/**
 * Fetch SEO settings by page path
 */
export async function getSEOByPath(path: string): Promise<SEOSetting | null> {
  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('seo_settings')
    .select('*')
    .eq('page_path', path)
    .single()

  if (error) {
    // SEO settings might not exist for all pages, this is okay
    return null
  }

  return data
}

// ============================================
// REVALIDATION
// ============================================

/**
 * Revalidate all pages after content updates
 */
export async function revalidateAllPages() {
  revalidatePath('/')
  revalidatePath('/properties')
  revalidatePath('/experiences')
  revalidatePath('/blog')
}
