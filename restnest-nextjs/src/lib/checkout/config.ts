export type CheckoutMode = 'disabled' | 'mock'

export function checkoutMode(env: Record<string, string | undefined> = process.env): CheckoutMode {
  if (env.NODE_ENV === 'production' || env.CHECKOUT_MODE !== 'mock') return 'disabled'
  try {
    const origin = new URL(env.CHECKOUT_ORIGIN ?? '')
    return origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
      && !origin.username && !origin.password && origin.pathname === '/' && !origin.search && !origin.hash
      ? 'mock' : 'disabled'
  } catch { return 'disabled' }
}

export function checkoutOrigin(env: Record<string, string | undefined> = process.env) {
  return checkoutMode(env) === 'mock' ? new URL(env.CHECKOUT_ORIGIN!).origin : null
}
