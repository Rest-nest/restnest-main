/**
 * The origin every absolute URL on a page is resolved against, in one place.
 *
 * Three readers, and a hard-coded copy of the value in any of them drifts from the
 * others: `seo.ts` resolves `canonical`, `og:url`, `metadataBase` and any relative
 * `og_image_url` against it, and `sitemap.ts` used to build every URL from its own
 * literal. Both held `'https://restnest.ca'`, so **a staging build emitted production
 * URLs**.
 *
 * Measured 2026-12-13 on the staging preview, and the reading it corrected matters:
 * `/management` emitted `https://restnest.ca/restnest-pool-twilight.webp` as its
 * `og:image`, and that answers 404 — but the file is not missing. It is present on
 * staging (`https://staging.restnest.ca:8443/restnest-pool-twilight.webp`, 200
 * `image/webp`, 546,542 B) and git-tracked at `restnest-nextjs/public/`. Production
 * 404s on it only because production has not been deployed with the rebuilt page yet
 * (#101). So the "apex og:image 404" had been recorded as a production asset gap when
 * it was a staging metadata bug pointing at a host that does not have the asset.
 * Production's own `/management` `og:image` was never affected: it is an Unsplash URL
 * answering 200 `image/jpeg`, 472,046 B.
 *
 * CommonJS, not TypeScript, for the same reason `media-hosts.js` is: `src/lib/site-url.test.mjs`
 * requires it before any compiler runs, and `allowJs` in `tsconfig.json` lets the TS side
 * import it by name (`layout.tsx` already does exactly that for `media-hosts`).
 */

/**
 * The production origin. This is the hard-coded literal it replaces, so a build that sets
 * no override — which is every production build — resolves to exactly what it resolved to
 * before. Changing this value changes production.
 */
const PRODUCTION_SITE_URL = 'https://restnest.ca'

/**
 * Validate rather than trust. `layout.tsx` does `new URL(SITE_URL)`, so a malformed override
 * would throw during the build; refusing it and keeping the default turns a typo into
 * unchanged behaviour instead of a failed build.
 *
 * The refusal is not silent where it counts: `scripts/deploy-preview.sh` checks the value it
 * is about to export and exits 1 on anything malformed, so a bad value never reaches a build
 * at all. This function is the backstop for a build started some other way.
 *
 * @param {unknown} value
 * @returns {string} an absolute http(s) URL with no trailing slash, or the production default
 */
function normalizeSiteUrl(value) {
  if (typeof value !== 'string') return PRODUCTION_SITE_URL
  const trimmed = value.trim()
  if (!trimmed) return PRODUCTION_SITE_URL
  // Same refusals as `normalizeMediaHost` in media-hosts.js: a list or a wildcard is a
  // misconfiguration, and choosing one of them would put an origin on the page that nobody
  // chose. A bare hostname with no scheme is refused too, because `new URL` accepts it and
  // would yield `href: null` rather than an origin.
  if (/[\s,*%]/.test(trimmed)) return PRODUCTION_SITE_URL
  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    return PRODUCTION_SITE_URL
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return PRODUCTION_SITE_URL
  if (!parsed.hostname) return PRODUCTION_SITE_URL
  return trimmed.replace(/\/+$/, '')
}

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
function siteUrlFromEnv(env = process.env) {
  return normalizeSiteUrl(env?.NEXT_PUBLIC_SITE_URL)
}

// Written out as a literal `process.env.X` rather than read through a variable: Next inlines
// `NEXT_PUBLIC_*` by text substitution, so a value reached through a variable does not survive
// bundling. `media-hosts.js` records the same rule for the same reason.
const SITE_URL = siteUrlFromEnv({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
})

module.exports = {
  PRODUCTION_SITE_URL,
  SITE_URL,
  normalizeSiteUrl,
  siteUrlFromEnv,
}