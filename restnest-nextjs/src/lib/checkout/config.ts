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

export function checkoutOrigin(env: Record<string, string | undefined> = process.env) {
  return checkoutMode(env) === 'staging' ? new URL(env.CHECKOUT_ORIGIN!).origin : null
}
