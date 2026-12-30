export type CheckoutMode = 'disabled' | 'staging'

export function checkoutMode(env: Record<string, string | undefined> = process.env): CheckoutMode {
  if (env.CHECKOUT_MODE !== 'staging' || env.CHECKOUT_STAGING_WRITE_ENABLED !== 'true') return 'disabled'
  try {
    const origin = new URL(env.CHECKOUT_ORIGIN ?? '')
    const local = origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
    const hostedStaging = origin.protocol === 'https:'
      && origin.hostname !== 'restnest.ca' && origin.hostname !== 'www.restnest.ca'
      && origin.hostname !== 'admin.restnest.ca'
    return (local || hostedStaging) && !origin.username && !origin.password
      && origin.pathname === '/' && !origin.search && !origin.hash ? 'staging' : 'disabled'
  } catch { return 'disabled' }
}

export function checkoutRewardsShareDatabase(env: Record<string, string | undefined> = process.env) {
  const guestUrl = env.GUEST_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL
  const guideUrl = env.GUEST_GUIDE_SUPABASE_URL
  if (!guestUrl || !guideUrl) return false
  try { return new URL(guestUrl).origin === new URL(guideUrl).origin } catch { return false }
}

export function checkoutOrigin(env: Record<string, string | undefined> = process.env) {
  return checkoutMode(env) === 'staging' ? new URL(env.CHECKOUT_ORIGIN!).origin : null
}

export function hostawayCheckoutOrigin(env: Record<string, string | undefined> = process.env) {
  if (env.CHECKOUT_MODE !== 'hostaway' || env.HOSTAWAY_RESERVATION_WRITES_ENABLED !== 'true'
    || !/^[a-f0-9]{64}$/i.test(env.HOSTAWAY_CHECKOUT_IDEMPOTENCY_SECRET ?? '')) return null
  const origin = env.CHECKOUT_ORIGIN
  return origin === 'https://restnest.ca' || origin === 'https://www.restnest.ca' ? origin : null
}

export function hostawayReviewOrigin(env: Record<string, string | undefined> = process.env) {
  if (env.CHECKOUT_MODE !== 'hostaway' || env.HOSTAWAY_CHECKOUT_REVIEW_ENABLED !== 'true') return null
  const origin = env.CHECKOUT_ORIGIN
  return origin === 'https://restnest.ca' || origin === 'https://www.restnest.ca' ? origin : null
}

export function hostawayCardSetupOrigin(env: Record<string, string | undefined> = process.env) {
  if (env.HOSTAWAY_ONSITE_CHECKOUT_ENABLED !== 'true'
    || !/^(sk|rk)_live_\S+$/.test(env.STRIPE_SECRET_KEY ?? '')
    || !env.STRIPE_PUBLISHABLE_KEY?.startsWith('pk_live_')) return null
  return hostawayReviewOrigin(env) && hostawayCheckoutOrigin(env)
}

export function directCardCheckoutOrigin(env: Record<string, string | undefined> = process.env) {
  if (env.RESTNEST_DIRECT_CARD_ENABLED !== 'true' || !env.STRIPE_DIRECT_WEBHOOK_SECRET?.startsWith('whsec_')) return null
  return hostawayCardSetupOrigin(env)
}

export function inquiryCardCheckoutOrigin(env: Record<string, string | undefined> = process.env) {
  return env.HOSTAWAY_INQUIRY_SAVE_CARD_ENABLED === 'true' ? hostawayCardSetupOrigin(env) : null
}

export function hostawayEtransferSettings(env: Record<string, string | undefined> = process.env) {
  const origin = hostawayReviewOrigin(env) && hostawayCheckoutOrigin(env)
  const email = env.HOSTAWAY_ETRANSFER_EMAIL?.trim()
  if (!origin || env.HOSTAWAY_ETRANSFER_ENABLED !== 'true'
    || env.HOSTAWAY_ONSITE_CHECKOUT_ENABLED !== 'true' || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return { origin, email }
}
