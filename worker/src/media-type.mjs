// Media serving policy for `/media/*` (RN-S5).
//
// The Worker serves R2 objects to unauthenticated browsers on the API origin,
// and until now it answered with whatever `Content-Type` the uploader's browser
// declared (`index.ts` stored `file.type` verbatim) plus
// `Access-Control-Allow-Origin: *`. `X-Content-Type-Options: nosniff` makes that
// *worse*, not better: sniffing is what a browser would otherwise do to a
// mislabelled file, and with it disabled an explicitly declared `text/html` is
// honoured exactly. So an owner-document upload named `evil.html` — or any object
// whose stored metadata says html, however it got there — was a page on
// `restnest-staging-api.restnest.workers.dev`, written by an uploader and read by
// whoever opens the link. The keys are unguessable, not authorized, so the same
// handler also makes every stored document public to anyone holding its URL.
//
// Three rules live here, all as pure functions so the refusals are testable:
//
//   mediaResponseMeta()  — what a *read* may claim. A small allowlist renders
//                          inline; everything else is `application/octet-stream`
//                          with `Content-Disposition: attachment`, which cannot
//                          execute as a document in any mainstream browser.
//                          This is the authoritative half, because the 2,115
//                          objects already in the bucket carry metadata this
//                          change did not write and cannot be rewritten from
//                          here (no token, and no reason to touch real data).
//   uploadMediaType()    — what a *write* may store. Script-capable types and
//                          extensions are refused with a code the UI can name;
//                          anything else is stored as the type the read path
//                          will actually emit, so `media_objects.content_type`
//                          stops being a claim about intent and becomes a claim
//                          about behaviour.
//   mediaCorsHeaders()   — who may read those bytes *from a script on another
//                          origin*. The wildcard is gone: only an allowlisted
//                          origin is echoed, never `*`, never with credentials.
//                          See its comment for the one flow that needs it.
//
// `image/svg+xml` is excluded from both lists on purpose. An SVG in `<img>` is
// already script-free (image mode never runs script), but the same bytes opened
// as a document are a script on this origin, and the only difference between
// those two cases is what the visitor does with the URL. Nothing in the deployed
// data references an SVG — 1,042 media URLs across the public property API are
// jpg/webp/png/jpeg only — so the cost of excluding it today is a photo manager
// that says "use a raster image" instead of a gallery that shows nothing.

/** Sent on every media response that may render. Ignored for subresources, binding as a document. */
export const MEDIA_DOCUMENT_CSP = "default-src 'none'; sandbox"

/** Types that may be rendered as a document on the media origin. */
export const INLINE_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/x-icon',
  'video/mp4',
  'video/webm',
  // Owner documents are the one non-image this set carries: the PDF viewer is
  // out-of-process in every browser that matters here, and refusing inline PDFs
  // would break the owner-document review flow that motivated the upload path.
  'application/pdf',
])

/**
 * Declared types that say nothing. Present on objects backfilled from Supabase
 * (`… || 'application/octet-stream'` was the fallback there) and from clients
 * that never inspect a File. Treating them as unknown — rather than as a type
 * the read path must honour — is what keeps real images rendering.
 */
const UNINFORMATIVE_TYPES = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'content/unknown'])

/** Types that can execute, or be parsed as a document, when navigated to. */
export const SCRIPT_CAPABLE_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-javascript',
  'application/ecmascript',
  'text/ecmascript',
  'application/x-shockwave-flash',
])

/** Extensions refused at upload, whatever the browser declared. */
export const SCRIPT_CAPABLE_EXTENSIONS = new Set(['html', 'htm', 'xhtml', 'xht', 'svg', 'svgz', 'js', 'mjs', 'cjs'])

const EXTENSION_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
}

/** `uploads/owner-documents/7c1f-lease.pdf` → `pdf`; a key with no suffix → `''`. */
export function extensionOf(key) {
  const name = String(key ?? '').split('/').pop() ?? ''
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return ''
  return name.slice(dot + 1).toLowerCase()
}

/** The type a key's own extension claims, or `''` when the suffix is unknown. */
export function typeForExtension(key) {
  return EXTENSION_TYPES[extensionOf(key)] ?? ''
}

/** `text/html; charset=utf-8` → `text/html`; absent → `''`. */
function normalizeType(value) {
  const raw = String(value ?? '').split(';')[0].trim().toLowerCase()
  return raw.length ? raw : ''
}

function isUninformative(value) {
  return UNINFORMATIVE_TYPES.has(value)
}

/**
 * A filename for `Content-Disposition`, reduced to characters that cannot break
 * out of the quoted string or smuggle a header. Keys are already sanitized at
 * upload; this is for the ones the backfill wrote.
 */
export function safeFilename(key) {
  const name = String(key ?? '').split('/').pop() ?? ''
  const trimmed = name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)
  return trimmed || 'download'
}

/**
 * Headers a media response may carry, as data rather than as a Response, so the
 * policy is testable without a Worker runtime. `csp` is the sandbox header where
 * rendering it cannot cost anything, and `null` for the one inline format whose
 * viewer it would disable.
 *
 * `declaredType` is whatever the object's R2 metadata says; the caller has
 * already lost the distinction between "the uploader said this" and "our own
 * backfill said this", which is why the allowlist is a whitelist and not a
 * blocklist.
 */
export function mediaResponseMeta({ declaredType, key } = {}) {
  const declared = normalizeType(declaredType)
  const byExtension = typeForExtension(key)
  const effective = isUninformative(declared) ? byExtension : declared

  if (effective === 'application/pdf') {
    // The one inline type where `sandbox` is not free. The HTML spec's sandboxed
    // flag disables plugins, and the built-in viewer is a plugin, so sending it
    // here would break owner-document review to defend a format that renders
    // out-of-process anyway. nosniff + the allowlist already pin this claim.
    return { contentType: effective, disposition: null, csp: null }
  }
  if (effective && INLINE_MEDIA_TYPES.has(effective)) {
    return { contentType: effective, disposition: null, csp: MEDIA_DOCUMENT_CSP }
  }
  // Nothing safe to say: download it. `attachment` is the whole fix for the
  // classes this handler used to serve as pages, and it holds for objects whose
  // metadata this change never wrote.
  return {
    contentType: 'application/octet-stream',
    disposition: `attachment; filename="${safeFilename(key)}"`,
    csp: MEDIA_DOCUMENT_CSP,
  }
}

/**
 * What an upload may store. Returns `{ ok: false, error }` for the shapes that
 * would become a document on read, and the exact type the read path will emit
 * otherwise — so a stored `image/jpeg` is a promise the serve path keeps.
 */
export function uploadMediaType({ declaredType, key } = {}) {
  const declared = normalizeType(declaredType)
  const extension = extensionOf(key ?? '')

  if (SCRIPT_CAPABLE_TYPES.has(declared)) return { ok: false, error: 'unsafe_type', declaredType: declared }
  if (SCRIPT_CAPABLE_EXTENSIONS.has(extension)) return { ok: false, error: 'unsafe_extension', extension }

  const meta = mediaResponseMeta({ declaredType: declared, key })
  return { ok: true, contentType: meta.contentType, disposition: meta.disposition }
}

/**
 * Cross-origin read policy for `/media/*`.
 *
 * `Access-Control-Allow-Origin: *` on this handler bought nothing and cost the
 * only access property the bucket has left: with a wildcard, any page on any
 * origin can read any object whose key it holds — scriptably, into a blob, and
 * keep on reading because the response is `immutable` for a year. Media keys are
 * unguessable, not authorized, and `uploads/accounting-invoices/…pdf` sits in the
 * same bucket under the same handler as the property gallery.
 *
 * The wildcard is not needed for anything that renders today. Measured across the
 * three deployed apps on 2026-12-07: every visible use of a media URL is a
 * subresource (`<img>`, CSS background, the Next image optimiser, `<a href>` for a
 * download, `<iframe src="…pdf#view=FitH">` for the invoice preview) and
 * cross-origin *subresources* are not gated by CORS at all — that is why removing
 * the header leaves galleries, carousels and PDF previews working. Nothing anywhere
 * sets `crossorigin`, and the two canvas users do not touch remote bytes:
 * `GuidePhotoField.tsx` resizes a `File` the operator just picked, and the guest-portal
 * invoice stamps a logo read from `public/assets` server-side.
 *
 * Exactly one flow does need a cross-origin read, and it needs it from an origin
 * already on the list: `InvoicesTab.tsx:177` runs `fetch(inv.fileUrl)` to copy an
 * uploaded invoice into Google Drive, where `fileUrl` is a `/media/…` URL. That is a
 * CORS-mode GET from the admin SPA's own origin, so an allowlist echo keeps it and a
 * wildcard is not what it requires.
 *
 * `Vary: Origin` goes out whether or not the answer is yes, because the response now
 * depends on the request's Origin. Measured the same day, the Worker's own
 * `workers.dev` origin is not edge-cached (no `cf-cache-status` on three repeats,
 * while `staging.restnest.ca` does send one), so this header is computed per request
 * in practice; `Vary` is what keeps that true if a cache rule is ever added in front.
 *
 * Fail-closed on purpose: an empty or missing allowlist yields no CORS at all. That
 * costs the Drive-sync copy, not the gallery.
 *
 * @returns {Record<string, string>} headers to merge into the media response
 */
export function mediaCorsHeaders({ origin, allowedOrigins } = {}) {
  const requested = String(origin ?? '').trim()
  const allow = allowedOrigins instanceof Set
    ? allowedOrigins
    : new Set(Array.isArray(allowedOrigins) ? allowedOrigins : [])
  // `*` is refused even if it reaches the allowlist, so the echoed value can never
  // become the wildcard again through configuration.
  if (!requested || requested === '*' || !allow.has(requested)) return { Vary: 'Origin' }
  return { 'Access-Control-Allow-Origin': requested, Vary: 'Origin' }
}

const MEDIA_ROUTE_PREFIX = '/media/'
const MEDIA_READ_METHODS = new Set(['GET', 'HEAD'])

/**
 * Reduce a configured host value to a comparable hostname, or `''` for "no host
 * configured". Copy-paste is the failure mode being designed for: people paste
 * `https://media-staging.restnest.ca/media` or a URL with a trailing slash into a
 * var named `*_HOST`, and an exact string compare against `url.hostname` would then
 * silently never match — which is the dangerous direction, because the gate reading
 * "not the media host" means "route everything normally".
 *
 * Deliberately strict about what counts: what comes out is either a hostname character
 * set or nothing at all. `localhost` survives (single label, which is what `wrangler dev`
 * reports), and the shapes that do not — comma-separated lists, wildcards, embedded
 * spaces, a leading dot — are refused rather than half-parsed, because the comparison
 * downstream is exact and a partial match reads as a configured gate.
 *
 * @param {unknown} value
 * @returns {string} normalised hostname, or '' when the value grants nothing
 */
export function normalizeMediaHost(value) {
  if (typeof value !== 'string') return ''
  let host = value.trim().toLowerCase()
  if (!host) return ''
  // A list, a wildcard or an embedded space is a misconfiguration, not a hostname.
  // Parsing `https://a.ca , https://b.ca` down to `a.ca` would leave the gate matching
  // one origin while the operator believes it covers two, so the whole value is refused
  // and the host stays an ordinary API host — the unset behaviour.
  if (/[\s,*%]/.test(host)) return ''
  if (host.includes('://')) host = host.slice(host.indexOf('://') + 3)
  host = host.split('/')[0].split('?')[0].split('#')[0]
  host = host.split('@').pop() ?? ''
  host = host.replace(/:\d+$/, '')
  host = host.replace(/\.+$/, '')
  return /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/.test(host) ? host : ''
}

/**
 * The invariant RN-S5's last half exists to make structural.
 *
 * On the cookieless media origin this Worker has exactly two routes — `GET` and
 * `HEAD` on `/media/<key>` — so nothing answered there can carry a `Set-Cookie`, no
 * matter what a later commit adds to the router. Everything else on that hostname is
 * a 404 that never reaches an auth handler, and it is a 404 rather than a 403 so the
 * host does not confirm that routes exist.
 *
 * `OPTIONS /media/<key>` is the one exception, and it is not a route: a preflight
 * carries no bytes and sets no cookie, and refusing it would silently change the CORS
 * answer on the new host the moment a caller adds a header to the invoice → Drive
 * fetch. It is answered from the media allowlist, never from `corsHeaders`, so the
 * response cannot advertise `Access-Control-Allow-Credentials` — this origin must not
 * become a credentialed one (RN-S13/RN-S19).
 *
 * `hostname` must come from `new URL(request.url)`, which is the Worker's own request
 * URL and therefore truthful. Never from `X-Forwarded-Host`/`Host`: under the nginx
 * variant of this plan both are rewritten to the Worker hostname, and anyone calling
 * `…workers.dev` directly can set them to anything — RN-S1's lesson, that a trust
 * boundary must not hang on a header the client controls.
 *
 * An unconfigured or unusable `mediaHost` answers `not-media-host` for every request,
 * which is what lets this code ship days before the DNS record exists and makes
 * rollback a var change.
 *
 * @param {{ hostname?: string, mediaHost?: unknown, method?: string, pathname?: string }} input
 * @returns {'not-media-host' | 'media-read' | 'media-preflight' | 'refuse'}
 */
export function mediaHostDecision({ hostname, mediaHost, method, pathname } = {}) {
  const host = normalizeMediaHost(mediaHost)
  if (!host || host !== normalizeMediaHost(hostname)) return 'not-media-host'
  // No assumed verb: an absent method must not become a read.
  const verb = String(method ?? '').toUpperCase()
  const isMediaPath = typeof pathname === 'string'
    && pathname.startsWith(MEDIA_ROUTE_PREFIX)
    && pathname.length > MEDIA_ROUTE_PREFIX.length
  if (!isMediaPath) return 'refuse'
  if (MEDIA_READ_METHODS.has(verb)) return 'media-read'
  return verb === 'OPTIONS' ? 'media-preflight' : 'refuse'
}

/**
 * The storage prefixes a response may still be carrying, oldest source first.
 *
 * Content rows store the original Supabase Storage URLs. `rewriteMediaUrls` points them
 * at the R2-backed media route so no consumer — public site, admin SPA, or HTML embedded
 * in a CMS field — keeps naming the old storage host.
 *
 * This used to know one prefix. Measured 2026-12-07, D1 holds 2,250 media values across
 * six columns and every one of them is legacy-prefixed, so one rule was enough — but it
 * stops being enough the moment the host moves, because three things write a *full* URL:
 * `handleMediaUpload` and `handleStorageMigrate` both persist `MEDIA_PUBLIC_BASE_URL`
 * into `media_objects.public_url`, `scripts/qa-content-check.sh` seeds cover rows with
 * the absolute API-host URL, and an admin save round-trips whatever the API returned.
 *
 * The third pair is the rollback rule, and it is why a var flip is honest insurance
 * rather than a one-way door: rows written while `MEDIA_HOST` was live map back to
 * whatever `MEDIA_PUBLIC_BASE_URL` says afterwards. Without it, backing the var out
 * would leave the media host baked into every row an admin touched during the window —
 * silent, because the old host keeps answering, and exactly the kind of thing a
 * "rollback is a var change" claim has to cover.
 */
export const LEGACY_MEDIA_PREFIX = 'https://supabase.restnest.ca/storage/v1/object/public/stoarge/'
export const DEFAULT_MEDIA_BASE = 'https://restnest-staging-api.restnest.workers.dev/media'

/**
 * @param {{ publicBase?: string, mediaHost?: unknown }} [options]
 * @returns {Array<[string, string]>} source prefixes in the order they must be applied
 */
export function mediaPrefixPairs({ publicBase = DEFAULT_MEDIA_BASE, mediaHost = '' } = {}) {
  const target = `${String(publicBase).replace(/\/+$/, '')}/`
  const pairs = [[LEGACY_MEDIA_PREFIX, target], [`${DEFAULT_MEDIA_BASE}/`, target]]
  const host = normalizeMediaHost(mediaHost)
  if (host) pairs.push([`https://${host}/media/`, target])
  return pairs
}

/**
 * Applies `mediaPrefixPairs` in order. A pair whose ends are equal is skipped, which is
 * what keeps the default configuration a no-op for the API-host rule.
 *
 * @param {string} payload
 * @param {{ publicBase?: string, mediaHost?: unknown }} [options]
 * @returns {string}
 */
export function rewriteMediaUrls(payload, options = {}) {
  if (typeof payload !== 'string' || payload === '') return payload
  let out = payload
  for (const [from, to] of mediaPrefixPairs(options)) {
    if (from !== to && out.includes(from)) out = out.split(from).join(to)
  }
  return out
}
