import 'server-only'
import { guestPortalStore } from './store'
import { DEFAULT_GUEST_POLICY, parseGuestPolicy } from './policy-values'

export async function guestAccessPolicy() {
  if (process.env.GUEST_PORTAL_SETTINGS_ENABLED !== 'true') return DEFAULT_GUEST_POLICY
  const { data, error } = await guestPortalStore().from('guest_portal_settings')
    .select('address_hours,guide_hours,door_hours,checkout_hours').eq('id', 1).single()
  const policy = parseGuestPolicy(data)
  if (error || !policy) throw new Error('Guest access policy unavailable')
  return policy
}

