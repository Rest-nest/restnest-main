// ============================================
// Supabase → D1 Migration Bridge
// ============================================
// This file acts as a migration bridge. Initially it re-exports from
// the new D1 client, then gradually replaces implementations as the
// migration progresses.
// ============================================

// TODO: Full migration to Cloudflare D1 (ADR-007, ADR-008)
// See: CHECKLIST.md, ADR-007.md, ADR-008.md for roadmap

// === TEMPORARY: Re-export from D1 client ===
// These will be replaced one-for-one as the migration progresses.
// Importing code should eventually import from '@/lib/d1-client' instead.

// Re-export types temporarily so imports don't break
export type {
  Property,
  PropertyImage,
  PropertyImageCategoryConfig,
  BlogPost,
  Experience,
  ExperienceImage,
  Inquiry,
  SEOSetting,
  Amenity,
  DashboardStats,
  Owner,
  OwnerDocument,
  OwnerProperty,
  Guest,
  GuestInterest,
  Activity,
  PropertyLocation,
  SleepRoom
} from './d1-client';

// ============================================
// Temporary: Keep supabase client for reference
// === During migration window ===
// ============================================

// Supabase client — will be removed after full D1 migration
// const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
// const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// export const supConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// export const supabase = supConfigured
//   ? createClient(supabaseUrl, supabaseAnonKey)
//   : null;

// ============================================
// MIGRATION ROADMAP (for reference)
// ============================================

/**
 * Phase 1 — Bridge (this phase):
 *   - Add d1-client.ts with D1 query helpers
   - Update admin-auth.ts to use D1 auth mode
   - Update propertyOrder.ts to use D1 queries
   - Update hooks to import from d1-client instead of supabase

 * Phase 2 — Auth Migration:
   - Implement PBKDF2 first-party auth (ADR-008)
   - Migrate sessions from Supabase to D1
   - Remove supabaseConfigured / VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY

 * Phase 3 — Data Migration:
   - Export 17,628 rows from Supabase
   - Import to D1 (resolve index conflicts)
   - Verify row counts match

 * Phase 4 — Cleanup:
   - Remove all supabase imports
   - Remove VITE_SUPABASE_ env vars from .env*
   - Update wrangler.toml bindings
   - Full D1-only mode

 * Phase 5 — Verification:
   - Run all tests against D1
   - Verify /api/properties returns rows
   - Verify admin CRUD works
   - Update CHECKLIST.md
 */

// ============================================
// Supabase Client (KEEP FOR NOW — will be removed)
// ============================================

// Import actual Supabase client for reference during migration window
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = supConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

// ============================================
// Helper: Detect if we're in migration mode
// ============================================

/**
 * Check if Supabase is configured — used during migration transition.
 * After full migration, this should always return false and code
 * should rely on D1 or Worker API endpoints instead.
 */
export const isSupabaseMigrationComplete = (): boolean => {
  // TODO: After full migration, this should be determined by
  // whether D1 has the required data, not by env vars
  return supConfigured;
};

// ============================================
// Export for gradual migration
// ============================================

// Export both the old supabase client AND the new d1-client
// Importing code can gradually switch over export { supabase, d1 } from './supabase';

export { supabase, supConfigured };
