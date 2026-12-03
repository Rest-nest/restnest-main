export type HostawayCheckoutAccess = { attemptId: string; token: string; direct?: boolean }
export type Stay = { checkIn: string; checkOut: string; guests: number; name: string; email: string; phone: string }

export function hostawayCheckoutUrl(slug: string) {
  return `/booking/checkout?property=${encodeURIComponent(slug)}`
}

export function hostawayRecoveryKey(propertyPath: string) {
  return `restnest-hostaway-attempt:${propertyPath}`
}

export function readHostawayCheckoutAccess(propertyPath: string): HostawayCheckoutAccess | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(hostawayRecoveryKey(propertyPath)) ?? 'null')
    if (typeof value?.attemptId === 'string' && typeof value?.token === 'string') return value
  } catch { /* Browsers can disable storage. */ }
  return null
}

export function hostawayDraftKey(propertyPath: string) {
  return `restnest-hostaway-checkout-prefill:${propertyPath}`
}

export function readHostawayCheckoutStay(propertyPath: string): Stay | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(hostawayDraftKey(propertyPath)) ?? 'null')
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value.checkIn) && /^\d{4}-\d{2}-\d{2}$/.test(value.checkOut)
      && Number.isInteger(value.guests) && [value.name, value.email, value.phone].every(field => typeof field === 'string' && field.trim())) return value
  } catch { /* Browsers can disable storage. */ }
  return null
}

export async function requestHostawayCheckout<T>(propertyPath: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${propertyPath}/checkout-quote`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.error || 'Checkout is temporarily unavailable.')
  return result
}
