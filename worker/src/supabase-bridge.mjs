// Supabase session verification for the Content Studio bridge (D-023).
//
// The production admin SPA signs in with Supabase. The Content Studio panel
// lives on the content Worker, which holds no Supabase credentials (D-020).
// This module lets the Worker verify the SPA's Supabase session server-side
// without any secret: GET /auth/v1/user on the Supabase host with the user's
// bearer token and the public anon key, then a claim check on the verified
// user's app_metadata. app_metadata is written only by Supabase admins (users
// cannot set it on themselves), so an owner-set claim
// `{"restnest_panel":"super_admin"}` is trustworthy authorization. No claim
// (or an unverifiable session) means denied — fail-closed.

export const PANEL_CLAIM_NAME = 'restnest_panel'
export const PANEL_CLAIM_VALUE = 'super_admin'

export async function fetchSupabaseUser(fetchImpl, supabaseUrl, anonKey, token, timeoutMs = 5000) {
  const base = String(supabaseUrl ?? '').replace(/\/+$/, '')
  if (!base || !anonKey || !token) return null
  let response
  try {
    response = await fetchImpl(`${base}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
      },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    return null
  }
  if (!response || !response.ok) return null
  try {
    const data = await response.json()
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null
  } catch {
    return null
  }
}

export function hasPanelClaim(user) {
  const meta = user && typeof user === 'object' ? user.app_metadata : null
  return Boolean(
    meta && typeof meta === 'object' && !Array.isArray(meta) &&
    meta[PANEL_CLAIM_NAME] === PANEL_CLAIM_VALUE,
  )
}
