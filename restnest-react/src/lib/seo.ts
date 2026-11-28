import { type SEOSetting } from './queries';
import { getLocationDetails } from './supabase';

/**
 * SEO Utilities for handling fallbacks
 *
 * These utilities ensure that empty strings from Supabase are treated as null,
 * allowing proper fallback to default values. This matches the behavior of the
 * old Astro site and ensures consistent SEO across the application.
 */

interface SEOData {
  pageTitle: string;
  pageDescription: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  keywords: string;
  canonicalUrl: string;
}

interface SEODefaults {
  title: string;
  description: string;
  image: string;
  keywords: string;
  canonicalUrl: string;
}

/**
 * Sanitize SEO field - converts empty strings to null for proper fallback
 */
function sanitizeSEOField(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Generate SEO data with proper fallbacks
 * Handles both null and empty string values from Supabase
 */
export function generateSEOData(
  seoSettings: SEOSetting | null,
  defaults: SEODefaults
): SEOData {
  const pageTitle = sanitizeSEOField(seoSettings?.meta_title) || defaults.title;
  const pageDescription = sanitizeSEOField(seoSettings?.meta_description) || defaults.description;
  const ogTitle = sanitizeSEOField(seoSettings?.og_title) || pageTitle;
  const ogDescription = sanitizeSEOField(seoSettings?.og_description) || pageDescription;
  const ogImage = sanitizeSEOField(seoSettings?.og_image_url) || defaults.image;
  const keywords = sanitizeSEOField(seoSettings?.keywords) || defaults.keywords;
  const canonicalUrl = sanitizeSEOField(seoSettings?.canonical_url) || defaults.canonicalUrl;

  return {
    pageTitle,
    pageDescription,
    ogTitle,
    ogDescription,
    ogImage,
    keywords,
    canonicalUrl
  };
}

/**
 * Generate property-specific SEO defaults
 */
export function generatePropertySEO(property: {
  id: string;
  title: string;
  location: string;
  slug: string;
  max_guests: number;
  bedrooms: number;
  bathrooms: number;
  price_per_night: number | null;
  price_type: string;
  featured_image_url?: string | null;
}): SEODefaults {
  const priceType = property.price_type === 'month' ? 'month' : 'night';
  const priceDisplay = `$${property.price_per_night?.toLocaleString() || 0}`;
  const locationName = getLocationDetails(property.location).name;

  return {
    title: `${property.title} | RestNest Luxury Rentals`,
    description: `Luxury rental property in ${locationName}. ${property.max_guests} guests, ${property.bedrooms} bedrooms, ${property.bathrooms} bathrooms. From ${priceDisplay} per ${priceType}.`,
    image: property.featured_image_url || '/hero.avif',
    keywords: `${property.title}, luxury rental, ${locationName}, vacation rental, ${property.bedrooms} bedroom, British Columbia`,
    canonicalUrl: `https://restnest.ca/properties/${property.slug}`
  };
}

/**
 * Generate blog post-specific SEO defaults
 */
export function generateBlogSEO(post: {
  title: string;
  slug: string;
  excerpt?: string | null;
  category?: string | null;
  featured_image_url?: string | null;
}): SEODefaults {
  return {
    title: `${post.title} | RestNest Blog`,
    description: post.excerpt || `Read ${post.title} on the RestNest blog.`,
    image: post.featured_image_url || '/hero.avif',
    keywords: `${post.title}, RestNest, luxury travel, ${post.category || 'travel'}, British Columbia`,
    canonicalUrl: `https://restnest.ca/blog/${post.slug}`
  };
}

/**
 * Generate experience-specific SEO defaults
 */
export function generateExperienceSEO(experience: {
  title: string;
  slug: string;
  short_description?: string | null;
  category?: string | null;
  season?: string | null;
  featured_image_url?: string | null;
}): SEODefaults {
  return {
    title: `${experience.title} | RestNest Luxury Experiences`,
    description: experience.short_description || `Luxury experience: ${experience.title}. Discover exceptional experiences in British Columbia.`,
    image: experience.featured_image_url || '/hero.avif',
    keywords: `${experience.title}, luxury experience, ${experience.category || 'experience'}, ${experience.season || 'all season'}, British Columbia`,
    canonicalUrl: `https://restnest.ca/experiences/${experience.slug}`
  };
}
