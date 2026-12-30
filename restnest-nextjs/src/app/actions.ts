'use server'

import * as db from '@/lib/supabase-content'
import { workerOrigin } from '@/lib/restnest-api'
import { revalidatePath } from 'next/cache'
import {
  getAllBlogPosts as fetchAllBlogPosts,
  getAllExperiences as fetchAllExperiences,
  getAllProperties as fetchAllProperties,
  getAllSeoSettings,
  getBlogPostBySlug as fetchBlogPostBySlug,
  getExperienceBySlug as fetchExperienceBySlug,
  getExtraordinaryProperties as fetchExtraordinaryProperties,
  getFeaturedBlogPosts as fetchFeaturedBlogPosts,
  getFeaturedExperiences as fetchFeaturedExperiences,
  getFeaturedProperties as fetchFeaturedProperties,
  getPropertiesForHome as fetchPropertiesForHome,
  getPropertyBySlug as fetchPropertyBySlug,
} from '@/lib/restnest-api'

// ============================================
// PROPERTY QUERIES (Cloudflare Worker + D1)
// ============================================

export async function getAllProperties() {
  if (!workerOrigin) return db.getAllProperties()
  return fetchAllProperties()
}

export async function getPropertiesForHome() {
  if (!workerOrigin) return db.getPropertiesForHome()
  return fetchPropertiesForHome()
}

export async function getExtraordinaryProperties() {
  if (!workerOrigin) return db.getExtraordinaryProperties()
  return fetchExtraordinaryProperties()
}

export async function getPropertyBySlug(slug: string) {
  if (!workerOrigin) return db.getPropertyBySlug(slug)
  return fetchPropertyBySlug(slug)
}

export async function getFeaturedProperties(limit = 3) {
  if (!workerOrigin) return db.getFeaturedProperties(limit)
  return fetchFeaturedProperties(limit)
}

// ============================================
// EXPERIENCE QUERIES
// ============================================

export async function getAllExperiences() {
  if (!workerOrigin) return db.getAllExperiences()
  return fetchAllExperiences()
}

export async function getExperienceBySlug(slug: string) {
  if (!workerOrigin) return db.getExperienceBySlug(slug)
  return fetchExperienceBySlug(slug)
}

export async function getFeaturedExperiences(limit = 3) {
  if (!workerOrigin) return db.getFeaturedExperiences(limit)
  return fetchFeaturedExperiences(limit)
}

// ============================================
// BLOG QUERIES
// ============================================

export async function getAllBlogPosts() {
  if (!workerOrigin) return db.getAllBlogPosts()
  return fetchAllBlogPosts()
}

export async function getBlogPostBySlug(slug: string) {
  if (!workerOrigin) return db.getBlogPostBySlug(slug)
  return fetchBlogPostBySlug(slug)
}

export async function getFeaturedBlogPosts(limit = 3) {
  if (!workerOrigin) return db.getFeaturedBlogPosts(limit)
  return fetchFeaturedBlogPosts(limit)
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
  if (!workerOrigin) return db.getSEOByEntity(entityType, entityId)
  const rows = await getAllSeoSettings()
  const match = rows.find((row) => row.entity_type === entityType && row.entity_id === entityId)
  return (match as SEOSetting | undefined) ?? null
}

/**
 * Fetch SEO settings by page path
 */
export async function getSEOByPath(path: string): Promise<SEOSetting | null> {
  if (!workerOrigin) return db.getSEOByPath(path)
  const rows = await getAllSeoSettings()
  const match = rows.find((row) => row.page_path === path)
  return (match as SEOSetting | undefined) ?? null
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
