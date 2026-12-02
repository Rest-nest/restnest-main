export type HostawayCheckoutAccess = { attemptId: string; token: string }

export function hostawayRecoveryKey() {
  return `restnest-hostaway-attempt:${window.location.pathname}`
}

export function readHostawayCheckoutAccess(): HostawayCheckoutAccess | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(hostawayRecoveryKey()) ?? 'null')
    if (typeof value?.attemptId === 'string' && typeof value?.token === 'string') return value
  } catch { /* Browsers can disable storage. */ }
  return null
}

export async function requestHostawayCheckout<T>(body: Record<string, unknown>): Promise<T> {
  const response = await fetch(window.location.pathname.replace(/\/$/, '') + '/checkout-quote', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Checkout is temporarily unavailable.')
  return result
}
