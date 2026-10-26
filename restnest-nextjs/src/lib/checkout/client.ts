export class CheckoutApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

export function forgetMissingAttempt(error: unknown) {
  return error instanceof CheckoutApiError && [401, 404].includes(error.status)
}

/** Blocked storage must never turn a completed API response into an apparent payment failure. */
export function storageGet(key: string): string | null {
  try { return sessionStorage.getItem(key) } catch { return null }
}
export function storageSet(key: string, value: string) {
  try { sessionStorage.setItem(key, value) } catch { /* Recovery remains in this page's memory. */ }
}
export function storageRemove(key: string) {
  try { sessionStorage.removeItem(key) } catch { /* Optional browser persistence. */ }
}

export async function checkoutRequest<T>(action: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(`/api/checkout/${action}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
  let result: { error?: string }
  try { result = await response.json() } catch { throw new CheckoutApiError('Checkout returned an unreadable response. Check the existing attempt before retrying.', response.status) }
  if (!response.ok) throw new CheckoutApiError(result.error ?? 'Checkout is unavailable.', response.status)
  return result as T
}

let bootstrap: Promise<unknown> | null = null
export async function initializeCheckout() {
  const initialize = () => checkoutRequest('session', {})
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('restnest-checkout-session', initialize)
  // Fallback serializes one tab only; initial cross-tab bootstrap is unsupported without Web Locks.
  if (!bootstrap) bootstrap = initialize().finally(() => { bootstrap = null })
  return bootstrap
}
