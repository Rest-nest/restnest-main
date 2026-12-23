// Supabase session verification for the Content Studio bridge (D-023) and the
// Owner CRM identities (D-024).
//
// The production admin SPA signs in with Supabase. The Content Studio panel and
// the Owner CRM live on the content Worker, which holds no Supabase credentials
// (D-020). This module lets the Worker verify the SPA's Supabase session
// server-side without any secret: GET /auth/v1/user on the Supabase host with
// the user's bearer token and the public anon key, then a claim check on the
// verified user's app_metadata. app_metadata is written only by Supabase admins
// (users cannot set it on themselves), so an owner-set claim of
// {"restnest_panel":"super_admin"} or {"restnest_panel":"crm_agent"} is
// trustworthy authorization. No claim (or an unverifiable session) means denied —
// fail-closed.

export const PANEL_CLAIM_NAME = 'restnest_panel'
export const PANEL_CLAIM_VALUE = 'super_admin'
// D-024: Owner CRM in production runs on this Worker, and its users are the
// production Supabase accounts (D-018) — there is no second password store to
// sign agents into. A second claim value therefore admits an agent through the
// same door, and the handler mints a session with no admin authority for it.
// Anything else, including a bare restnest_panel, stays denied.
export const AGENT_CLAIM_VALUE = 'crm_agent'
export const PANEL_CLAIM_VALUES = [PANEL_CLAIM_VALUE, AGENT_CLAIM_VALUE]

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
  return panelRoleFor(user) !== null
}

/**
 * The authority an admitted claim carries, or null when the claim denies entry.
 * Exact string match only: 'admin', 'Super_Admin', an array or a nested object
 * all answer null, so a user-written metadata value can never approximate the
 * owner-set one.
 */
export function panelRoleFor(user) {
  const meta = user && typeof user === 'object' ? user.app_metadata : null
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
  const claim = meta[PANEL_CLAIM_NAME]
  if (claim === PANEL_CLAIM_VALUE) return 'super_admin'
  if (claim === AGENT_CLAIM_VALUE) return 'crm_agent'
  return null
}

/** A display name for a bridged agent, from the Supabase profile if it has one. */
export function agentDisplayName(user, email) {
  const meta = user && typeof user === 'object' ? user.user_metadata : null
  const candidates = meta && typeof meta === 'object' && !Array.isArray(meta)
    ? [meta.full_name, meta.name, meta.displayName, meta.preferred_username]
    : []
  const named = candidates
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .find((value) => value.length > 0)
  const fallback = String(email ?? '').split('@')[0].trim()
  return (named || fallback || 'CRM agent').slice(0, 80)
}

