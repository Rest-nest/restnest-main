// Request-origin policy for cookie-authenticated writes and session cookies.
//
// D1 has no RLS, so the Worker's per-handler admin check is the only
// authorization boundary (see docs/security/SECURITY_REVIEW_2026-12.md §1).
// That boundary is reached with the victim's own session cookie unless
// cross-site writes are refused, so the check lives here, at the router,
// rather than in each handler.
//
// Two rules, both derived only from headers a browser controls and JS cannot
// forge (Origin, Referer and Sec-Fetch-* are forbidden or automatic):
//
//   csrfViolation()      — a mutating request that carries the admin session
//                          cookie must present an allowlisted Origin (or, when
//                          the browser omits Origin on a same-origin POST,
//                          Sec-Fetch-Site: same-origin|none).
//   cookieSitePolicy()   — SameSite=Lax whenever the caller and the page share
//                          a host, SameSite=None only for a genuine cross-origin
//                          client, and Secure taken from the Worker's own request
//                          protocol instead of a caller-supplied header (RN-S13).

import { parseCookies } from './auth-utils.mjs'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Cookie whose presence makes a write a CSRF risk. */
export const SESSION_COOKIE_NAME = 'restnest_session'

const ORIGIN_SCHEMES = new Set(['http:', 'https:'])

/**
 * Turn the configured `ALLOWED_ORIGINS` into the exact-match set both the CORS
 * header and csrfViolation() consume.
 *
 * This set is not only a CORS list: since RN-S1 it decides which Origin may
 * *write* with a stolen browser, and since `8736a9a` it decides which origin may
 * script-read `/media/*`. So an entry is a grant, and a malformed entry used to
 * be a grant that silently did nothing useful — `https://staging.restnest.ca/`
 * with a trailing slash matched no header, and a bare `*` would have echoed the
 * caller's own origin with credentials attached, which is the wildcard the
 * narrowing removed. Validation here keeps the deployed list honest: entries are
 * trimmed, comma-split, deduplicated and reduced to `scheme://host[:port]`, and
 * anything that cannot be one — a wildcard, another scheme, a path, a query, a
 * fragment, credentials, or a string `new URL` rejects — is dropped and reported
 * in `rejected` instead of becoming a rule.
 *
 * @param {Iterable<unknown>} values raw configured values, each possibly comma-separated
 * @returns {{ origins: Set<string>, rejected: string[] }}
 */
export function parseAllowedOrigins(values) {
  const origins = new Set()
  const rejected = []
  for (const value of values ?? []) {
    if (typeof value !== 'string') continue
    for (const piece of value.split(',')) {
      const raw = piece.trim()
      if (!raw) continue
      let url
      try {
        url = new URL(raw)
      } catch {
        rejected.push(raw)
        continue
      }
      const isBareOrigin = ORIGIN_SCHEMES.has(url.protocol)
        && url.pathname === '/'
        && !url.search
        && !url.hash
        && !url.username
        && !url.password
      if (!isBareOrigin) {
        rejected.push(raw)
        continue
      }
      origins.add(url.origin)
    }
  }
  return { origins, rejected }
}

function originFrom(value) {
  if (!value) return null
  const raw = value.trim()
  if (raw === '' || raw === 'null') return null
  try {
    const url = new URL(raw)
    return url.origin
  } catch {
    return null
  }
}

/**
 * The request's caller origin: Origin, falling back to Referer's origin for
 * navigations and browsers that omit Origin on same-origin POSTs.
 */
export function callerOrigin(request) {
  return originFrom(request.headers.get('Origin')) || originFrom(request.headers.get('Referer'))
}

/**
 * Returns a reason code when a cookie-bearing write is not same-site, else null.
 * `allowed` is the CORS allowlist (the same exact-match set used for CORS), so a
 * browser on an allowed origin keeps working and nothing else can write.
 */
export function csrfViolation(request, allowed) {
  if (SAFE_METHODS.has(String(request.method || 'GET').toUpperCase())) return null
  const cookies = parseCookies(request.headers.get('Cookie'))
  if (!cookies[SESSION_COOKIE_NAME]) return null

  const origin = callerOrigin(request)
  if (!origin) {
    // No Origin and no Referer: only a same-origin or non-fetch request may be
    // missing both, and Sec-Fetch-Site is not settable from script.
    const site = request.headers.get('Sec-Fetch-Site')
    return site === 'same-origin' || site === 'none' ? null : 'origin_missing'
  }
  return allowed.has(origin) ? null : 'origin_not_allowed'
}

/**
 * Cookie flags for a session cookie minted or cleared by this request.
 * `forwardedHost` is set by our own nginx proxy; on a direct Worker call the
 * request host is the browser-facing host.
 */
export function cookieSitePolicy(request) {
  const url = new URL(request.url)
  const secure = url.protocol === 'https:'
  const origin = callerOrigin(request)
  if (!origin) return { secure, sameSite: 'Lax' }

  const forwardedHost = (request.headers.get('X-Forwarded-Host') || '').split(',')[0].trim()
  const browserHost = forwardedHost || url.host
  const sameSite = originHostMatches(origin, browserHost) ? 'Lax' : secure ? 'None' : 'Lax'
  return { secure, sameSite }
}

function originHostMatches(origin, host) {
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}
