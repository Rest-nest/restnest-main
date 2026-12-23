/**
 * Every origin this app loads media bytes from, in one place.
 *
 * Three other files used to keep their own copy of this list — `next.config.js`
 * (`images.remotePatterns`), `src/app/guest/GuestImage.tsx` (`optimizedHosts`) and
 * `src/app/layout.tsx` (the preconnect pair) — and a media host added to only one of
 * them fails in a different way each time: missing from `remotePatterns` the loader
 * throws `hostname is not allowed under your next.config.js`; missing from
 * `optimizedHosts` a `<GuestImage>` silently renders `unoptimized` and ships the
 * original multi-megabyte file; missing from the preconnects it only costs a DNS
 * round trip, which is why that one never gets noticed at all. The 2026-12-03 image
 * outage was exactly this drift. `src/lib/media-hosts.test.mjs` is the guard.
 *
 * CommonJS, not TypeScript, because `next.config.js` is read by Node before any
 * compiler runs (`allowJs` in tsconfig.json lets the TS side import it).
 *
 * The legacy entries stay on purpose. Rows in D1 still hold object URLs written
 * before the R2 migration, and `worker/src/index.ts:rewriteMediaUrls` only rewrites
 * the prefixes it is given, so a URL that reached the browser un-rewritten must stay
 * optimizable until step 9 of docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md retires
 * the legacy origin for good.
 */

/** Supabase storage, still answering on its own box (plan §1). */
const LEGACY_MEDIA_HOSTS = Object.freeze(['supabase.restnest.ca'])

/** The Worker's `/media/*` route — today's `MEDIA_PUBLIC_BASE_URL` host. */
const WORKER_MEDIA_HOSTS = Object.freeze(['restnest-staging-api.restnest.workers.dev'])

/**
 * Bare hostname for `NEXT_PUBLIC_MEDIA_HOST`, the cookieless media origin the Worker
 * gates on as `MEDIA_HOST`. Accepts whatever an operator pastes (scheme, path, port,
 * case) and returns `''` for anything that is not a hostname, so a malformed value
 * drops out of the allowlists instead of widening them.
 *
 * @param {unknown} value
 * @returns {string}
 */
function normalizeMediaHost(value) {
  if (typeof value !== 'string') return ''
  let host = value.trim().toLowerCase()
  if (!host) return ''
  // Same refusals as `worker/src/media-type.mjs:normalizeMediaHost`, which this mirrors:
  // a comma-separated list or a wildcard is a misconfiguration, and truncating it to its
  // first entry would let one origin stand in for several.
  if (/[\s,*%]/.test(host)) return ''
  if (host.includes('://')) host = host.slice(host.indexOf('://') + 3)
  host = host.split('/')[0].split('?')[0].split('#')[0]
  host = host.split('@').pop() ?? ''
  host = host.split(':')[0]
  host = host.replace(/\.+$/, '')
  // Positive validation, so a value that is not a hostname drops out of the allowlists
  // instead of widening them: no spaces, no wildcard, no leading dot, no `*` origin.
  if (!/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/.test(host)) return ''
  return host
}

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {string[]} deduped hostnames, legacy first
 */
function mediaHostsFromEnv(env = process.env) {
  const configured = normalizeMediaHost(env?.NEXT_PUBLIC_MEDIA_HOST)
  return [...new Set([...LEGACY_MEDIA_HOSTS, ...WORKER_MEDIA_HOSTS, configured].filter(Boolean))]
}

/**
 * Origins worth a preconnect, beyond the API origin `layout.tsx` already warms.
 *
 * Deliberately empty while `NEXT_PUBLIC_MEDIA_HOST` is unset: media is then same-path
 * (`/media/*` on the API origin), so the existing API preconnect already covers it and
 * adding another warm-up would be noise. The moment media gets its own host, that host
 * needs the pair — which is why it is derived here rather than written twice.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {string[]}
 */
function mediaPreconnectHostsFromEnv(env = process.env) {
  const configured = normalizeMediaHost(env?.NEXT_PUBLIC_MEDIA_HOST)
  if (!configured) return []
  return [...new Set([configured, ...WORKER_MEDIA_HOSTS])]
}

// Written out as a literal `process.env.X` rather than read through a variable:
// Next inlines `NEXT_PUBLIC_*` by text substitution, so `GuestImage.tsx` — which runs
// in the browser, where `process.env` is empty — only sees the configured host if the
// reference survives bundling.
const MEDIA_HOSTS = Object.freeze(mediaHostsFromEnv({
  NEXT_PUBLIC_MEDIA_HOST: process.env.NEXT_PUBLIC_MEDIA_HOST,
}))
const MEDIA_PRECONNECT_HOSTS = Object.freeze(mediaPreconnectHostsFromEnv({
  NEXT_PUBLIC_MEDIA_HOST: process.env.NEXT_PUBLIC_MEDIA_HOST,
}))

module.exports = {
  LEGACY_MEDIA_HOSTS,
  WORKER_MEDIA_HOSTS,
  MEDIA_HOSTS,
  MEDIA_PRECONNECT_HOSTS,
  normalizeMediaHost,
  mediaHostsFromEnv,
  mediaPreconnectHostsFromEnv,
  /** Hosts that may appear in `remotePatterns` for reasons other than media. */
  NON_MEDIA_IMAGE_HOSTS: Object.freeze([
    'images.unsplash.com',
    'restnest.ca',
    'placehold.co',
    'www.visitwestside.com',
  ]),
}
