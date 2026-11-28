import 'server-only'
import { createClient } from '@supabase/supabase-js'

export function guestPortalStore() {
  const url = process.env.GUEST_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) throw new Error('Guest portal database credentials are missing')
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** Guide content lives with the admin properties, separate from guest OTP data. */
export function guestGuideStore() {
  const url = process.env.GUEST_GUIDE_SUPABASE_URL
  const serviceKey = process.env.GUEST_GUIDE_SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) throw new Error('Guest guide database credentials are missing')
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
