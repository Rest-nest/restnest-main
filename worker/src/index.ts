import { createD1Adapter } from './adapter'
import { buildOverview, overviewQueries, resolveRange } from './analytics-overview.mjs'
import { changesQuery, parseSince, resolveChangeTables } from './changes.mjs'
import { ledgerSyncStatements } from './ledger.mjs'
import { PUBLIC_TABLES } from './tables'
import {
  CODE_LIFETIME_SECONDS,
  GUEST_COOKIE,
  SESSION_LIFETIME_SECONDS,
  codeHash,
  findGuestReservation,
  getVerifiedReservation,
  newCode,
  newToken,
  sendGuestCode,
} from './guest'
import {
  clearSessionCookie,
  createSessionToken,
  parseCookies,
  sessionCookie,
  sessionExpiryIso,
  sessionTtlSeconds,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from './auth'
import { cookieSitePolicy, csrfViolation } from './request-security.mjs'
import { parseJsonColumns, parseJsonRows } from './row-codec.mjs'

interface RouteContext {
  request: Request
  env: Env
  url: URL
  db: ReturnType<typeof createD1Adapter>
}

function allowedOrigins(env: Env): Set<string> {
  const values = [env.ALLOWED_ORIGIN, env.ALLOWED_ORIGINS]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean)
  return new Set(values)
}

function corsHeaders(request: Request, env: Env): HeadersInit {
  const origin = request.headers.get('Origin')
  if (!origin || !allowedOrigins(env).has(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-CSRF-Token',
    'Access-Control-Allow-Credentials': 'true',
    Vary: 'Origin',
  }
}

// Content still stores the original Supabase Storage URLs in D1. Responses are
// rewritten to the R2-backed media route so no consumer (public site, admin SPA,
// HTML embedded in CMS fields) keeps pointing at the old storage host.
const LEGACY_MEDIA_PREFIX = 'https://supabase.restnest.ca/storage/v1/object/public/stoarge/'
const DEFAULT_MEDIA_BASE = 'https://restnest-staging-api.restnest.workers.dev/media'

function mediaBase(env?: Env): string {
  return (env?.MEDIA_PUBLIC_BASE_URL || DEFAULT_MEDIA_BASE).replace(/\/$/, '')
}

function rewriteMediaUrls(payload: string, env?: Env): string {
  if (!payload.includes(LEGACY_MEDIA_PREFIX)) return payload
  return payload.split(LEGACY_MEDIA_PREFIX).join(`${mediaBase(env)}/`)
}

function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

// Same as json() but points any stored Supabase Storage URL at the R2 media
// route. Used by handlers whose payload contains CMS content or image URLs.
function jsonMedia(context: RouteContext, data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(rewriteMediaUrls(JSON.stringify(data), context.env), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function boundedInt(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

// Cookie flags and cross-site write policy live in request-security.mjs: they
// are derived from the Worker's own request URL and from browser-controlled
// Origin/Referer/Sec-Fetch-Site headers, never from x-origin-scheme or
// x-forwarded-proto, which any direct caller of workers.dev can forge (RN-S13).

function nowIso(): string {
  return new Date().toISOString()
}

function safeUser(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    raw_app_meta_data: row.raw_app_meta_data,
    raw_user_meta_data: row.raw_user_meta_data,
    created_at: row.created_at,
    updated_at: row.updated_at,
    last_sign_in_at: row.last_sign_in_at,
  }
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = await request.json()
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    // Fall through to the validation error below.
  }
  throw new Error('invalid_json')
}

async function checkRateLimit(
  db: ReturnType<typeof createD1Adapter>,
  key: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  const now = new Date()
  const row = await db.first<{ count: number; expires_at: string }>(
    'SELECT count, expires_at FROM rate_limits WHERE key = ?',
    [key],
  )
  if (!row || new Date(row.expires_at) <= now) {
    await db.run(
      `INSERT INTO rate_limits (key, count, window_start, expires_at)
       VALUES (?, 1, ?, ?)
       ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start, expires_at = excluded.expires_at`,
      [key, now.toISOString(), new Date(now.getTime() + windowSeconds * 1000).toISOString()],
    )
    return true
  }
  if (row.count >= max) return false
  await db.run('UPDATE rate_limits SET count = count + 1 WHERE key = ?', [key])
  return true
}

async function getSessionUser(
  db: ReturnType<typeof createD1Adapter>,
  request: Request,
): Promise<Record<string, unknown> | null> {
  const token = (parseCookies(request.headers.get('Cookie')) as Record<string, string>).restnest_session
  if (!token) return null
  const tokenHash = await sha256Hex(token)
  const row = await db.first<Record<string, unknown>>(
    `SELECT s.id AS session_id, s.expires_at, s.revoked_at, u.id, u.email, u.role,
            u.raw_app_meta_data, u.raw_user_meta_data, u.created_at, u.updated_at, u.last_sign_in_at
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?
     LIMIT 1`,
    [tokenHash],
  )
  if (!row || row.revoked_at || new Date(String(row.expires_at)) <= new Date()) return null
  await db.run('UPDATE auth_sessions SET last_seen_at = ? WHERE id = ?', [nowIso(), row.session_id])
  return safeUser(row)
}

async function isAdmin(db: ReturnType<typeof createD1Adapter>, userId: unknown): Promise<boolean> {
  const row = await db.first<{ one: number }>(
    'SELECT 1 AS one FROM admin_user_roles WHERE user_id = ? LIMIT 1',
    [userId],
  )
  return Boolean(row)
}

async function handleLogin(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const ip = context.request.headers.get('CF-Connecting-IP') || context.request.headers.get('X-Forwarded-For') || 'unknown'
  const ipHash = await sha256Hex(ip)
  const allowed = await checkRateLimit(context.db, `login:ip:${ipHash}`, 20, 15 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!email || !password) return json({ error: 'email_and_password_required' }, 400, headers)

  const emailAllowed = await checkRateLimit(context.db, `login:email:${await sha256Hex(email)}`, 5, 15 * 60)
  if (!emailAllowed) return json({ error: 'rate_limited' }, 429, headers)

  const user = await context.db.first<Record<string, unknown>>(
    'SELECT id, email, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, last_sign_in_at FROM users WHERE lower(email) = ? LIMIT 1',
    [email],
  )
  const credential = user
    ? await context.db.first<{ password_hash: string; failed_attempts: number; locked_until: string | null }>(
        'SELECT password_hash, failed_attempts, locked_until FROM user_credentials WHERE user_id = ?',
        [user.id],
      )
    : null

  if (!user || !credential) {
    return json({ error: 'invalid_credentials' }, 401, headers)
  }
  if (credential.locked_until && new Date(credential.locked_until) > new Date()) {
    return json({ error: 'account_locked' }, 423, headers)
  }
  const valid = await verifyPassword(password, credential.password_hash)
  if (!valid) {
    await context.db.run(
      'UPDATE user_credentials SET failed_attempts = failed_attempts + 1, updated_at = ? WHERE user_id = ?',
      [nowIso(), user.id],
    )
    return json({ error: 'invalid_credentials' }, 401, headers)
  }

  await context.db.run(
    'UPDATE user_credentials SET failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE user_id = ?',
    [nowIso(), user.id],
  )
  await context.db.run('UPDATE users SET last_sign_in_at = ? WHERE id = ?', [nowIso(), user.id])

  const token = createSessionToken()
  const tokenHash = await sha256Hex(token)
  await context.db.run(
    `INSERT INTO auth_sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, ip_hash, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), user.id, tokenHash, nowIso(), sessionExpiryIso(), nowIso(), ipHash, context.request.headers.get('User-Agent')],
  )

  const response = json({ user: safeUser(user) }, 200, headers)
  response.headers.append('Set-Cookie', sessionCookie(token, sessionTtlSeconds(), cookieSitePolicy(context.request)))
  return response
}

async function handleLogout(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const token = (parseCookies(context.request.headers.get('Cookie')) as Record<string, string>).restnest_session
  if (token) {
    await context.db.run('UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ?', [nowIso(), await sha256Hex(token)])
  }
  const response = json({ ok: true }, 200, headers)
  response.headers.append('Set-Cookie', clearSessionCookie(cookieSitePolicy(context.request)))
  return response
}

async function handleMe(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const user = await getSessionUser(context.db, context.request)
  if (!user) return json({ error: 'unauthenticated' }, 401, headers)
  const admin = await isAdmin(context.db, user.id)
  return json({ user: { ...user, is_admin: admin } }, 200, headers)
}

function normalizeProperty(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null
  // Structured columns (location object, document and sleep lists) are decoded by
  // row-codec, which /admin/rows/properties now uses too; booleans stay here.
  const result = parseJsonColumns('properties', row)
  if (typeof result.is_featured === 'number') result.is_featured = Boolean(result.is_featured)
  if (typeof result.hidden === 'number') result.hidden = Boolean(result.hidden)
  if (typeof result.is_extraordinary === 'number') result.is_extraordinary = Boolean(result.is_extraordinary)
  if (typeof result.is_password_protected === 'number') result.is_password_protected = Boolean(result.is_password_protected)
  if (typeof result.hostaway_connected === 'number') result.hostaway_connected = Boolean(result.hostaway_connected)
  return result
}

async function fetchPropertyImages(db: ReturnType<typeof createD1Adapter>, propertyId: unknown): Promise<Record<string, unknown>[]> {
  return db.all<Record<string, unknown>>('SELECT * FROM property_images WHERE property_id = ? ORDER BY order_index ASC', [propertyId])
}

async function fetchPropertyAmenities(db: ReturnType<typeof createD1Adapter>, propertyId: unknown): Promise<Record<string, unknown>[]> {
  const rows = await db.all<Record<string, unknown>>(
    `SELECT a.* FROM property_amenities pa JOIN amenities a ON a.id = pa.amenity_id WHERE pa.property_id = ?`,
    [propertyId],
  )
  return rows.map((amenity) => ({ amenity_id: amenity.id, amenities: amenity }))
}

async function listProperties(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const include = context.url.searchParams.get('include') || 'images'
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT * FROM properties ORDER BY display_order ASC, created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    const normalized = await Promise.all(rows.map(async (row) => {
      const property = normalizeProperty(row) as Record<string, unknown>
      if (include.includes('images')) property.property_images = await fetchPropertyImages(context.db, row.id)
      if (include.includes('amenities')) property.property_amenities = await fetchPropertyAmenities(context.db, row.id)
      return property
    }))
    return jsonMedia(context, { rows: normalized, limit, offset }, 200, headers)
  } catch (error) {
    return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

async function getPropertyDetail(context: RouteContext, slug: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  if (!slug) return json({ error: 'slug_required' }, 400, headers)
  const row = await context.db.first<Record<string, unknown>>('SELECT * FROM properties WHERE slug = ? LIMIT 1', [slug])
  if (!row) return json({ error: 'not_found' }, 404, headers)
  const property = normalizeProperty(row) as Record<string, unknown>
  property.property_images = await fetchPropertyImages(context.db, row.id)
  property.property_amenities = await fetchPropertyAmenities(context.db, row.id)
  return jsonMedia(context, { row: property }, 200, headers)
}

function normalizeExperience(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null
  // inclusions is JSON text in D1; row-codec owns that contract for both surfaces.
  const result = parseJsonColumns('experiences', row)
  if (typeof result.is_featured === 'number') result.is_featured = Boolean(result.is_featured)
  return result
}

function normalizeBlogPost(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null
  const result = parseJsonColumns('blog_posts', row)
  if (typeof result.is_featured === 'number') result.is_featured = Boolean(result.is_featured)
  if (result.published_at === undefined && result.publish_date !== undefined) result.published_at = result.publish_date
  return result
}

async function fetchExperienceImages(
  db: ReturnType<typeof createD1Adapter>,
  experienceId: unknown,
): Promise<Record<string, unknown>[]> {
  return db.all<Record<string, unknown>>(
    'SELECT * FROM experience_images WHERE experience_id = ? ORDER BY order_index ASC, created_at ASC',
    [experienceId],
  )
}

async function listExperiences(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const include = context.url.searchParams.get('include') || 'images'
  try {
    const rows = await context.db.all<Record<string, unknown>>('SELECT * FROM experiences ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset])
    const normalized = await Promise.all(rows.map(async (row) => {
      const experience = normalizeExperience(row) as Record<string, unknown>
      if (include.includes('images')) experience.experience_images = await fetchExperienceImages(context.db, row.id)
      return experience
    }))
    return jsonMedia(context, { rows: normalized, limit, offset }, 200, headers)
  } catch (error) {
    return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

async function getExperienceBySlug(context: RouteContext, slug: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  if (!slug) return json({ error: 'slug_required' }, 400, headers)
  const row = await context.db.first<Record<string, unknown>>('SELECT * FROM experiences WHERE slug = ? LIMIT 1', [slug])
  if (!row) return json({ error: 'not_found' }, 404, headers)
  const experience = normalizeExperience(row) as Record<string, unknown>
  experience.experience_images = await fetchExperienceImages(context.db, row.id)
  return jsonMedia(context, { row: experience }, 200, headers)
}

async function listBlogPosts(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  try {
    const rows = await context.db.all<Record<string, unknown>>('SELECT * FROM blog_posts ORDER BY publish_date DESC, created_at DESC LIMIT ? OFFSET ?', [limit, offset])
    return jsonMedia(context, { rows: rows.map((row) => normalizeBlogPost(row)), limit, offset }, 200, headers)
  } catch (error) {
    return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

async function getBlogPostBySlug(context: RouteContext, slug: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  if (!slug) return json({ error: 'slug_required' }, 400, headers)
  const row = await context.db.first<Record<string, unknown>>('SELECT * FROM blog_posts WHERE slug = ? LIMIT 1', [slug])
  if (!row) return json({ error: 'not_found' }, 404, headers)
  return jsonMedia(context, { row: normalizeBlogPost(row) }, 200, headers)
}

async function listRows(context: RouteContext, table: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT * FROM "${table}" ORDER BY rowid DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    return jsonMedia(context, { rows, limit, offset }, 200, headers)
  } catch (error) {
    return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

async function getBySlug(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const slug = decodeURIComponent(context.url.pathname.replace('/api/properties/', ''))
  if (!slug) return json({ error: 'slug_required' }, 400, headers)
  const row = await context.db.first<Record<string, unknown>>('SELECT * FROM properties WHERE slug = ? LIMIT 1', [slug])
  if (!row) return json({ error: 'not_found' }, 404, headers)
  return json({ row }, 200, headers)
}

async function getTenantContent(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const page = decodeURIComponent(context.url.pathname.replace('/api/tenant-content/', ''))
  if (!page) return json({ error: 'page_required' }, 400, headers)
  const rows = await context.db.all<Record<string, unknown>>(
    'SELECT * FROM tenant_page_content WHERE page_key = ?',
    [page],
  )
  return jsonMedia(context, { rows }, 200, headers)
}

const PROPERTY_FIELDS = [
  'title', 'slug', 'location', 'price_per_night', 'max_guests', 'bedrooms', 'bathrooms',
  'square_footage', 'amenities', 'overview_content', 'bedrooms_content', 'pricing_content',
  'featured_image_url', 'is_featured', 'status', 'hidden', 'price_type', 'display_order',
  'is_extraordinary', 'hostaway_connected', 'hostaway_listing_id', 'maps_link', 'owner_name',
  'owner_email', 'owner_phone', 'owner_documents', 'street_address', 'city', 'state',
  'postal_code', 'country', 'pid', 'image_category_config', 'where_youll_sleep',
  'is_password_protected', 'license_number',
] as const

const NUMERIC_PROPERTY_FIELDS = new Set(['price_per_night', 'max_guests', 'bedrooms', 'bathrooms', 'square_footage', 'display_order', 'hostaway_listing_id'])
const BOOLEAN_PROPERTY_FIELDS = new Set(['is_featured', 'hidden', 'is_extraordinary', 'hostaway_connected', 'is_password_protected'])
const JSON_PROPERTY_FIELDS = new Set(['amenities', 'owner_documents', 'image_category_config', 'where_youll_sleep', 'location'])

function coercePropertyField(name: string, value: unknown): unknown {
  if (value === null) return null
  if (NUMERIC_PROPERTY_FIELDS.has(name)) return Number(value)
  if (BOOLEAN_PROPERTY_FIELDS.has(name)) return value ? 1 : 0
  if (JSON_PROPERTY_FIELDS.has(name)) return typeof value === 'string' ? value : JSON.stringify(value)
  return String(value)
}

async function requireAdminUser(context: RouteContext): Promise<Record<string, unknown> | Response> {
  const user = await getSessionUser(context.db, context.request)
  if (!user) return json({ error: 'unauthenticated' }, 401, corsHeaders(context.request, context.env))
  if (!(await isAdmin(context.db, user.id))) {
    return json({ error: 'forbidden' }, 403, corsHeaders(context.request, context.env))
  }
  return user
}

async function handleCreateProperty(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const slug = typeof body.slug === 'string' ? body.slug.trim() : ''
  if (!title || !slug) return json({ error: 'title_and_slug_required' }, 400, headers)

  const provided = PROPERTY_FIELDS.filter((field) => body[field] !== undefined)
  const columns = ['id', 'created_at', 'updated_at', ...provided]
  const now = nowIso()
  const values: unknown[] = [crypto.randomUUID(), now, now, ...provided.map((field) => coercePropertyField(field, body[field]))]
  const placeholders = columns.map(() => '?').join(', ')
  await context.db.run(
    `INSERT INTO properties (${columns.map((column) => `"${column}"`).join(', ')}) VALUES (${placeholders})`,
    values,
  )
  return json({ ok: true }, 201, headers)
}

async function handleUpdateProperty(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const provided = PROPERTY_FIELDS.filter((field) => body[field] !== undefined)
  if (provided.length === 0) return json({ error: 'no_fields_provided' }, 400, headers)

  const assignments = provided.map((field) => `"${field}" = ?`).join(', ')
  const values = [...provided.map((field) => coercePropertyField(field, body[field])), nowIso(), id]
  await context.db.run(`UPDATE properties SET ${assignments}, updated_at = ? WHERE id = ?`, values)
  return json({ ok: true }, 200, headers)
}

async function handleSetPropertyPassword(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const enabled = Boolean(body.enabled)
  const password = typeof body.password === 'string' ? body.password : ''

  if (enabled) {
    if (password) {
      if (password.length < 8) return json({ error: 'password_too_short' }, 400, headers)
      const hash = await hashPassword(password)
      await context.db.run(
        `INSERT INTO property_access_passwords (property_id, password_hash, updated_at, updated_by)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(property_id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        [id, hash, nowIso(), admin.id],
      )
      await context.db.run('DELETE FROM property_access_sessions WHERE property_id = ?', [id])
    } else {
      const existing = await context.db.first<{ one: number }>('SELECT 1 AS one FROM property_access_passwords WHERE property_id = ?', [id])
      if (!existing) return json({ error: 'password_required' }, 400, headers)
    }
    await context.db.run('UPDATE properties SET is_password_protected = 1, updated_at = ? WHERE id = ?', [nowIso(), id])
  } else {
    await context.db.run('DELETE FROM property_access_passwords WHERE property_id = ?', [id])
    await context.db.run('DELETE FROM property_access_sessions WHERE property_id = ?', [id])
    await context.db.run('UPDATE properties SET is_password_protected = 0, updated_at = ? WHERE id = ?', [nowIso(), id])
  }
  return json({ ok: true }, 200, headers)
}

async function handleMediaUpload(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const bucket = mediaBucket(context.env)
  if (!bucket) return json({ error: 'media_binding_missing' }, 503, headers)

  const form = await context.request.formData()
  const file = form.get('file')
  if (!(file instanceof File)) return json({ error: 'file_required' }, 400, headers)
  if (file.size > 10 * 1024 * 1024) return json({ error: 'file_too_large' }, 413, headers)

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
  // Optional logical folder (e.g. "properties/<id>" or "owner-documents") so
  // uploads stay grouped; each segment is sanitized and traversal is dropped.
  const rawFolder = form.get('folder')
  const folder = typeof rawFolder === 'string'
    ? rawFolder
        .split('/')
        .map((segment) => segment.replace(/[^a-zA-Z0-9._-]/g, '_'))
        .filter((segment) => segment && segment !== '.' && segment !== '..')
        .slice(0, 4)
        .join('/')
    : ''
  const key = folder
    ? `uploads/${folder}/${crypto.randomUUID()}-${safeName}`
    : `uploads/${crypto.randomUUID()}-${safeName}`
  await bucket.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'application/octet-stream' } })
  const base = context.env.MEDIA_PUBLIC_BASE_URL?.replace(/\/$/, '')
  const publicUrl = base ? `${base}/${key}` : `r2://${key}`
  const id = crypto.randomUUID()
  // Best-effort catalog write: the object is already stored in R2, so a D1
  // failure (e.g. daily write quota) must not fail the upload.
  try {
    await context.db.run(
      `INSERT INTO media_objects (id, r2_key, public_url, content_type, size_bytes, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, key, publicUrl, file.type || null, file.size, admin.id],
    )
  } catch {
    // catalog is advisory; the object URL is still returned below
  }
  return json({ object: { id, key, public_url: publicUrl, content_type: file.type || null, size_bytes: file.size } }, 201, headers)
}

async function handleMediaList(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const rows = await context.db.all<Record<string, unknown>>('SELECT * FROM media_objects ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset])
  return json({ rows, limit, offset }, 200, headers)
}

function mediaBucket(env: Env): R2Bucket | undefined {
  return env.restnest_staging_media ?? env.MEDIA
}

const MEDIA_CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
}

function mediaContentType(key: string): string {
  const extension = key.split('.').pop()?.toLowerCase() ?? ''
  return MEDIA_CONTENT_TYPES[extension] ?? 'application/octet-stream'
}

async function handleMediaObject(context: RouteContext, rawKey: string): Promise<Response> {
  const bucket = mediaBucket(context.env)
  if (!bucket) return new Response('media_binding_missing', { status: 503 })

  let key: string
  try {
    key = decodeURIComponent(rawKey)
  } catch {
    return new Response('bad_request', { status: 400 })
  }
  if (!key || key.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return new Response('not_found', { status: 404 })
  }

  const object = await bucket.get(key)
  if (!object) return new Response('not_found', { status: 404 })

  const headers = new Headers({
    'Content-Type': object.httpMetadata?.contentType || mediaContentType(key),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'ETag': `"${object.etag}"`,
    'Content-Length': String(object.size),
  })

  const ifNoneMatch = context.request.headers.get('if-none-match')?.replace(/"/g, '')
  if (ifNoneMatch && ifNoneMatch === object.etag) {
    return new Response(null, { status: 304, headers })
  }
  if (context.request.method === 'HEAD') {
    return new Response(null, { status: 200, headers })
  }
  return new Response(object.body, { status: 200, headers })
}

async function handlePropertyAccessVerify(context: RouteContext, slug: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const ip = context.request.headers.get('CF-Connecting-IP') || context.request.headers.get('X-Forwarded-For') || 'unknown'
  const ipHash = await sha256Hex(ip)
  const allowed = await checkRateLimit(context.db, `property-access:${ipHash}`, 20, 15 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const password = typeof body.password === 'string' ? body.password : ''
  if (!password) return json({ error: 'password_required' }, 400, headers)

  const property = await context.db.first<{ id: string }>('SELECT id FROM properties WHERE slug = ? AND is_password_protected = 1 LIMIT 1', [slug])
  if (!property) return json({ error: 'not_found_or_not_protected' }, 404, headers)

  const credential = await context.db.first<{ password_hash: string }>('SELECT password_hash FROM property_access_passwords WHERE property_id = ?', [property.id])
  if (!credential || !(await verifyPassword(password, credential.password_hash))) {
    return json({ error: 'invalid_password' }, 401, headers)
  }

  const token = createSessionToken()
  await context.db.run(
    'INSERT INTO property_access_sessions (token_hash, property_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    [await sha256Hex(token), property.id, sessionExpiryIso(), nowIso()],
  )
  return json({ ok: true, access_token: token }, 200, headers)
}

async function handleGuestRequestCode(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const env = context.env
  const otpSecret = env.GUEST_PORTAL_OTP_SECRET
  const emailConfigured = env.GUEST_PORTAL_EMAIL_PROVIDER === 'resend'
    ? Boolean(env.RESEND_API_KEY)
    : Boolean(env.MAILGUN_API_KEY && env.MAILGUN_DOMAIN)
  if (!otpSecret || otpSecret.length < 32 || !emailConfigured || !env.GUEST_PORTAL_FROM_EMAIL || !env.HOSTAWAY_CLIENT_ID || !env.HOSTAWAY_CLIENT_SECRET) {
    return json({ error: 'verification_unavailable' }, 503, headers)
  }

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const number = typeof body.number === 'string' ? body.number.trim() : undefined
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return json({ error: 'invalid_email' }, 400, headers)
  }

  const ip = context.request.headers.get('CF-Connecting-IP') || context.request.headers.get('X-Forwarded-For') || 'unknown'
  const ipHash = await sha256Hex(ip)
  const [ipAllowed, emailAllowed] = await Promise.all([
    checkRateLimit(context.db, `guest-request-ip:${ipHash}`, 30, 60 * 60),
    checkRateLimit(context.db, `guest-request-email:${await sha256Hex(email)}`, 5, 15 * 60),
  ])
  if (!ipAllowed || !emailAllowed) return json({ error: 'rate_limited' }, 429, headers)

  const challengeId = crypto.randomUUID()
  try {
    const reservation = await findGuestReservation(env, email, number)
    if (reservation) {
      const code = newCode()
      const hash = await codeHash(challengeId, code, otpSecret)
      await context.db.run(
        'INSERT INTO guest_login_challenges (id, email, reservation_id, code_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
        [challengeId, email, String(reservation.id), hash, new Date(Date.now() + CODE_LIFETIME_SECONDS * 1000).toISOString()],
      )
      try {
        await sendGuestCode(env, email, code)
      } catch {
        await context.db.run('DELETE FROM guest_login_challenges WHERE id = ?', [challengeId])
      }
    }
  } catch {
    return json({ error: 'verification_unavailable' }, 503, headers)
  }

  return json({ message: 'If these details match an eligible booking, a verification code has been sent.', challengeId }, 202, headers)
}

async function handleGuestVerify(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const env = context.env
  const otpSecret = env.GUEST_PORTAL_OTP_SECRET
  if (!otpSecret || otpSecret.length < 32) return json({ error: 'verification_unavailable' }, 503, headers)

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const challengeId = typeof body.challengeId === 'string' ? body.challengeId : ''
  const code = typeof body.code === 'string' ? body.code : ''
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) {
    return json({ error: 'invalid_code' }, 400, headers)
  }

  const ip = context.request.headers.get('CF-Connecting-IP') || context.request.headers.get('X-Forwarded-For') || 'unknown'
  const ipHash = await sha256Hex(ip)
  const allowed = await checkRateLimit(context.db, `guest-verify-ip:${ipHash}`, 60, 60 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  const challenge = await context.db.first<{ id: string; email: string; reservation_id: string; code_hash: string; expires_at: string; attempts: number; consumed_at: string | null }>(
    'SELECT id, email, reservation_id, code_hash, expires_at, attempts, consumed_at FROM guest_login_challenges WHERE id = ?',
    [challengeId],
  )
  if (!challenge || challenge.consumed_at || new Date(challenge.expires_at) <= new Date() || challenge.attempts >= 5) {
    return json({ error: 'invalid_or_expired_code' }, 400, headers)
  }

  await context.db.run('UPDATE guest_login_challenges SET attempts = attempts + 1 WHERE id = ?', [challengeId])
  const submittedHash = await codeHash(challengeId, code, otpSecret)
  if (submittedHash !== challenge.code_hash) {
    return json({ error: 'invalid_or_expired_code' }, 400, headers)
  }
  await context.db.run('UPDATE guest_login_challenges SET consumed_at = ? WHERE id = ?', [nowIso(), challengeId])

  try {
    const reservation = await getVerifiedReservation(context.env, challenge.reservation_id, challenge.email)
    if (!reservation) return json({ error: 'booking_unavailable' }, 403, headers)
  } catch {
    return json({ error: 'verification_unavailable' }, 503, headers)
  }

  const token = newToken()
  await context.db.run(
    'INSERT INTO guest_login_sessions (token_hash, email, reservation_id, expires_at) VALUES (?, ?, ?, ?)',
    [await sha256Hex(token), challenge.email, challenge.reservation_id, new Date(Date.now() + SESSION_LIFETIME_SECONDS * 1000).toISOString()],
  )

  const secure = cookieSitePolicy(context.request).secure
  const response = json({ success: true }, 200, headers)
  const attributes = [`restnest_guest_session=${encodeURIComponent(token)}`, 'HttpOnly', 'Path=/', `Max-Age=${SESSION_LIFETIME_SECONDS}`, 'SameSite=Strict']
  if (secure) attributes.push('Secure')
  response.headers.append('Set-Cookie', attributes.join('; '))
  return response
}

const EXPERIENCE_FIELDS = ['title', 'slug', 'category', 'season', 'type', 'short_description', 'description', 'duration', 'group_size', 'location', 'difficulty', 'price', 'inclusions', 'featured_image_url', 'is_featured', 'status'] as const
const BLOG_FIELDS = ['title', 'slug', 'excerpt', 'content', 'author', 'category', 'tags', 'featured_image_url', 'publish_date', 'is_featured', 'status'] as const
const AMENITY_FIELDS = ['name', 'category', 'icon', 'display_order', 'is_active'] as const
const ARRAY_FIELDS = new Set(['inclusions', 'tags'])

function coerceSimpleField(name: string, value: unknown): unknown {
  if (value === null) return null
  if (name === 'is_featured' || name === 'is_active') return value ? 1 : 0
  if (name === 'display_order') return Number(value)
  if (ARRAY_FIELDS.has(name)) return typeof value === 'string' ? value : JSON.stringify(value)
  return String(value)
}

async function handleSimpleCreate(context: RouteContext, table: string, fields: readonly string[], required: string[]): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  for (const field of required) {
    if (typeof body[field] !== 'string' || !String(body[field]).trim()) return json({ error: `${field}_required` }, 400, headers)
  }
  const provided = fields.filter((field) => body[field] !== undefined)
  const columns = ['id', 'created_at', 'updated_at', ...provided]
  const now = nowIso()
  const values: unknown[] = [crypto.randomUUID(), now, now, ...provided.map((field) => coerceSimpleField(field, body[field]))]
  await context.db.run(`INSERT INTO ${table} (${columns.map((column) => `"${column}"`).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values)
  return json({ ok: true }, 201, headers)
}

async function handleSimpleUpdate(context: RouteContext, table: string, fields: readonly string[], id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  const provided = fields.filter((field) => body[field] !== undefined)
  if (provided.length === 0) return json({ error: 'no_fields_provided' }, 400, headers)
  const assignments = provided.map((field) => `"${field}" = ?`).join(', ')
  const values = [...provided.map((field) => coerceSimpleField(field, body[field])), nowIso(), id]
  await context.db.run(`UPDATE ${table} SET ${assignments}, updated_at = ? WHERE id = ?`, values)
  return json({ ok: true }, 200, headers)
}

async function handleTenantContentUpdate(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  const tenantId = typeof body.tenant_id === 'string' ? body.tenant_id : ''
  const pageKey = typeof body.page_key === 'string' ? body.page_key : ''
  if (!tenantId || !pageKey || body.content === undefined) return json({ error: 'tenant_id_page_key_and_content_required' }, 400, headers)
  const content = typeof body.content === 'string' ? body.content : JSON.stringify(body.content)
  const existing = await context.db.first<{ one: number }>('SELECT 1 AS one FROM tenant_page_content WHERE tenant_id = ? AND page_key = ?', [tenantId, pageKey])
  if (existing) {
    await context.db.run('UPDATE tenant_page_content SET content = ?, updated_at = ? WHERE tenant_id = ? AND page_key = ?', [content, nowIso(), tenantId, pageKey])
  } else {
    await context.db.run('INSERT INTO tenant_page_content (id, tenant_id, page_key, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [crypto.randomUUID(), tenantId, pageKey, content, nowIso(), nowIso()])
  }
  return json({ ok: true }, 200, headers)
}

const INVOICE_FIELDS = [
  'vendor', 'description', 'date', 'amount', 'type', 'owner_id', 'owner_name', 'house_note',
  'note', 'status', 'created_by', 'file_url', 'file_name', 'google_drive_sync',
  'google_drive_file_id', 'google_drive_link', 'last_synced_to_drive', 'house_id',
  'house_name', 'group_id', 'payment_method',
] as const

const NUMERIC_INVOICE_FIELDS = new Set(['amount'])
const BOOLEAN_INVOICE_FIELDS = new Set(['google_drive_sync'])

function coerceInvoiceField(name: string, value: unknown): unknown {
  if (value === null) return null
  if (NUMERIC_INVOICE_FIELDS.has(name)) return Number(value)
  if (BOOLEAN_INVOICE_FIELDS.has(name)) return value ? 1 : 0
  return String(value)
}

/**
 * Replaces the PostgreSQL `sync_ledger_expense_from_invoice` trigger.
 * D1 has no triggers, so invoice writes must keep the owner ledger in sync here.
 */
async function syncLedgerExpenseForInvoice(
  db: ReturnType<typeof createD1Adapter>,
  invoiceId: string,
): Promise<void> {
  const invoice = await db.first<Record<string, unknown>>(
    'SELECT id, type, owner_id, house_id, house_name, vendor, description, date, amount FROM accounting_invoices WHERE id = ?',
    [invoiceId],
  )
  if (!invoice) {
    await db.run('DELETE FROM accounting_expenses WHERE invoice_id = ?', [invoiceId])
    return
  }
  await db.batch(ledgerSyncStatements(invoice))
}

async function listInvoices(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const limit = boundedInt(context.url.searchParams.get('limit'), 50, 1, 200)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const filters: string[] = []
  const params: unknown[] = []
  for (const field of ['type', 'status', 'owner_id', 'house_id', 'group_id']) {
    const value = context.url.searchParams.get(field)
    if (value) { filters.push(`"${field}" = ?`); params.push(value) }
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  const rows = await context.db.all<Record<string, unknown>>(
    `SELECT * FROM accounting_invoices ${where} ORDER BY date DESC, created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  )
  const total = await context.db.first<{ count: number }>(
    `SELECT COUNT(*) AS count FROM accounting_invoices ${where}`,
    params,
  )
  return json({ rows, total: total?.count ?? 0, limit, offset }, 200, headers)
}

async function createInvoice(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  if (typeof body.date !== 'string' || !body.date.trim()) return json({ error: 'date_required' }, 400, headers)
  if (body.amount === undefined || body.amount === null || !Number.isFinite(Number(body.amount))) {
    return json({ error: 'amount_required' }, 400, headers)
  }
  if (body.type !== undefined && body.type !== 'owner' && body.type !== 'business') {
    return json({ error: 'invalid_type' }, 400, headers)
  }
  const provided = INVOICE_FIELDS.filter((field) => body[field] !== undefined)
  const id = crypto.randomUUID()
  const now = nowIso()
  const columns = ['id', 'created_at', 'updated_at', ...provided]
  const values: unknown[] = [id, now, now, ...provided.map((field) => coerceInvoiceField(field, body[field]))]
  await context.db.run(
    `INSERT INTO accounting_invoices (${columns.map((column) => `"${column}"`).join(', ')})
     VALUES (${columns.map(() => '?').join(', ')})`,
    values,
  )
  await syncLedgerExpenseForInvoice(context.db, id)
  return json({ ok: true, id }, 201, headers)
}

async function updateInvoice(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const existing = await context.db.first<{ id: string }>('SELECT id FROM accounting_invoices WHERE id = ?', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  if (body.type !== undefined && body.type !== 'owner' && body.type !== 'business') {
    return json({ error: 'invalid_type' }, 400, headers)
  }
  if (body.amount !== undefined && (body.amount === null || !Number.isFinite(Number(body.amount)))) {
    return json({ error: 'invalid_amount' }, 400, headers)
  }
  const provided = INVOICE_FIELDS.filter((field) => body[field] !== undefined)
  if (provided.length === 0) return json({ error: 'no_fields_provided' }, 400, headers)
  const assignments = provided.map((field) => `"${field}" = ?`).join(', ')
  const values = [...provided.map((field) => coerceInvoiceField(field, body[field])), nowIso(), id]
  await context.db.run(
    `UPDATE accounting_invoices SET ${assignments}, updated_at = ? WHERE id = ?`,
    values,
  )
  await syncLedgerExpenseForInvoice(context.db, id)
  return json({ ok: true, id }, 200, headers)
}

async function deleteInvoice(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const existing = await context.db.first<{ id: string }>('SELECT id FROM accounting_invoices WHERE id = ?', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  // Delete the ledger row first; D1 only enforces ON DELETE CASCADE when foreign keys are enabled.
  await context.db.batch([
    { sql: 'DELETE FROM accounting_expenses WHERE invoice_id = ?', params: [id] },
    { sql: 'DELETE FROM accounting_invoices WHERE id = ?', params: [id] },
  ])
  return json({ ok: true, id }, 200, headers)
}

async function listBookings(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const limit = boundedInt(context.url.searchParams.get('limit'), 100, 1, 500)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const filters: string[] = []
  const params: unknown[] = []
  for (const field of ['status', 'payment_status', 'property_id', 'guest_id']) {
    const value = context.url.searchParams.get(field)
    if (value) { filters.push(`b."${field}" = ?`); params.push(value) }
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : ''
  const rows = await context.db.all<Record<string, unknown>>(
    `SELECT b.*,
            g.id AS guest__id, g.first_name AS guest__first_name, g.last_name AS guest__last_name,
            g.email AS guest__email, g.phone AS guest__phone,
            p.id AS property__id, p.title AS property__title, p.location AS property__location
       FROM bookings b
       LEFT JOIN guests g ON g.id = b.guest_id
       LEFT JOIN properties p ON p.id = b.property_id
       ${where}
       ORDER BY b.check_in_date DESC, b.created_at DESC
       LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  )
  const shaped = rows.map((row) => {
    const booking = { ...row }
    const guest = {
      id: booking.guest__id,
      first_name: booking.guest__first_name,
      last_name: booking.guest__last_name,
      email: booking.guest__email,
      phone: booking.guest__phone,
    }
    const property = {
      id: booking.property__id,
      title: booking.property__title,
      location: booking.property__location,
    }
    for (const key of Object.keys(booking)) {
      if (key.startsWith('guest__') || key.startsWith('property__')) delete booking[key]
    }
    if (guest.id) booking.guest = guest
    if (property.id) booking.property = property
    return booking
  })
  const total = await context.db.first<{ count: number }>(
    `SELECT COUNT(*) AS count FROM bookings b ${where}`,
    params,
  )
  return json({ rows: shaped, total: total?.count ?? 0, limit, offset }, 200, headers)
}

const ADMIN_TABLES = new Set([
  'guests', 'owners', 'activities', 'guest_interests', 'inquiries', 'seo_settings',
  'accounting_owners', 'accounting_houses', 'accounting_bookings', 'accounting_payouts',
  'locations', 'subscribers', 'owner_properties', 'property_images', 'experience_images',
  'property_amenities', 'tenant_content', 'tenant_page_content', 'tenants', 'bookings',
  'properties', 'amenities', 'experiences', 'blog_posts',
])

const ADMIN_ORDER_COLUMNS = ['created_at', 'updated_at', 'display_order', 'name', 'date', 'id', 'rowid']

interface TableColumn {
  name: string
  type: string
  notnull: number
  dflt_value: string | null
  pk: number
}

async function tableColumns(db: ReturnType<typeof createD1Adapter>, table: string): Promise<TableColumn[]> {
  return db.all<TableColumn>(`PRAGMA table_info("${table}")`)
}

function coerceColumnValue(column: TableColumn, value: unknown): unknown {
  if (value === null || value === undefined) return null
  const type = (column.type || '').toUpperCase()
  if (/INT|REAL|FLOA|DOUB|NUM|DEC/.test(type)) {
    const numeric = typeof value === 'number' ? value : Number(value)
    return Number.isFinite(numeric) ? numeric : value
  }
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 1 : 0
  return value
}

function adminTableOrResponse(context: RouteContext, table: string, headers: HeadersInit): Response | null {
  if (!ADMIN_TABLES.has(table)) return json({ error: 'table_not_allowed' }, 403, headers)
  return null
}

async function handleAdminRows(context: RouteContext, table: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const rejected = adminTableOrResponse(context, table, headers)
  if (rejected) return rejected
  const limit = boundedInt(context.url.searchParams.get('limit'), 100, 1, 500)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  try {
    const columns = await tableColumns(context.db, table)
    const names = new Set(columns.map((column) => column.name))
    const requestedOrder = context.url.searchParams.get('order')
    const order = [requestedOrder, ...ADMIN_ORDER_COLUMNS].find((candidate) => candidate && names.has(candidate)) ?? 'rowid'
    const direction = context.url.searchParams.get('direction') === 'asc' ? 'ASC' : 'DESC'
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT * FROM "${table}" ORDER BY "${order}" ${direction} LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    const total = await context.db.first<{ count: number }>(`SELECT COUNT(*) AS count FROM "${table}"`)
    // List columns arrive as JSON text from D1; the SPA expects the same shape
    // the public API gives it.
    return json({ table, rows: parseJsonRows(table, rows), total: total?.count ?? 0, limit, offset }, 200, headers)
  } catch (error) {
    return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

async function handleAdminCreateRow(context: RouteContext, table: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const rejected = adminTableOrResponse(context, table, headers)
  if (rejected) return rejected
  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  try {
    const columns = await tableColumns(context.db, table)
    const byName = new Map(columns.map((column) => [column.name, column]))
    const now = nowIso()
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : crypto.randomUUID()
    const insert: Record<string, unknown> = {}
    if (byName.has('id')) insert.id = id
    if (byName.has('created_at')) insert.created_at = now
    if (byName.has('updated_at')) insert.updated_at = now
    for (const [name, value] of Object.entries(body)) {
      if (name === 'id' || name === 'created_at' || name === 'updated_at') continue
      const column = byName.get(name)
      if (!column) continue
      insert[name] = coerceColumnValue(column, value)
    }
    const names = Object.keys(insert)
    if (names.length === 0) return json({ error: 'no_fields_provided' }, 400, headers)
    await context.db.run(
      `INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
      names.map((name) => insert[name]),
    )
    const row = byName.has('id')
      ? await context.db.first<Record<string, unknown>>(`SELECT * FROM "${table}" WHERE id = ?`, [id])
      : null
    return json({ ok: true, id, row: parseJsonColumns(table, row) }, 201, headers)
  } catch (error) {
    return json({ error: 'write_failed', message: error instanceof Error ? error.message : String(error) }, 400, headers)
  }
}

async function handleAdminUpdateRow(context: RouteContext, table: string, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const rejected = adminTableOrResponse(context, table, headers)
  if (rejected) return rejected
  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  try {
    const columns = await tableColumns(context.db, table)
    const byName = new Map(columns.map((column) => [column.name, column]))
    const updates: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(body)) {
      if (name === 'id' || name === 'created_at') continue
      const column = byName.get(name)
      if (!column) continue
      updates[name] = coerceColumnValue(column, value)
    }
    if (byName.has('updated_at') && updates.updated_at === undefined) updates.updated_at = nowIso()
    const names = Object.keys(updates)
    if (names.length === 0) return json({ error: 'no_fields_provided' }, 400, headers)
    await context.db.run(
      `UPDATE "${table}" SET ${names.map((name) => `"${name}" = ?`).join(', ')} WHERE id = ?`,
      [...names.map((name) => updates[name]), id],
    )
    const row = await context.db.first<Record<string, unknown>>(`SELECT * FROM "${table}" WHERE id = ?`, [id])
    return json({ ok: true, id, row: parseJsonColumns(table, row) }, 200, headers)
  } catch (error) {
    return json({ error: 'write_failed', message: error instanceof Error ? error.message : String(error) }, 400, headers)
  }
}

async function handleAdminDeleteRow(context: RouteContext, table: string, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const rejected = adminTableOrResponse(context, table, headers)
  if (rejected) return rejected
  try {
    await context.db.run(`DELETE FROM "${table}" WHERE id = ?`, [id])
    return json({ ok: true, id }, 200, headers)
  } catch (error) {
    return json({ error: 'write_failed', message: error instanceof Error ? error.message : String(error) }, 400, headers)
  }
}

async function handleAdminCounts(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  try {
    const [properties, owners, guests, bookings] = await Promise.all([
      context.db.first<{ count: number }>('SELECT COUNT(*) AS count FROM properties'),
      context.db.first<{ count: number }>('SELECT COUNT(*) AS count FROM owners'),
      context.db.first<{ count: number }>('SELECT COUNT(*) AS count FROM guests'),
      context.db.first<{ count: number }>('SELECT COUNT(*) AS count FROM bookings'),
    ])
    return json({
      properties: properties?.count ?? 0,
      owners: owners?.count ?? 0,
      guests: guests?.count ?? 0,
      bookings: bookings?.count ?? 0,
    }, 200, headers)
  } catch (error) {
    return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

// Admin analytics roll-up. Reads the event tables directly instead of the
// `analytics_daily_aggregates` table the Supabase-era route expected, which was
// never created in D1 and has nothing computing it. page_views and
// daily_page_stats stay out of ADMIN_TABLES on purpose — this is an explicit,
// admin-gated aggregation, not a generic row read.
async function handleAdminAnalyticsOverview(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const params = context.url.searchParams
  const range = resolveRange(
    { days: params.get('days'), from: params.get('from'), to: params.get('to') },
    new Date(),
  )
  const queries = overviewQueries(range, {
    pages: boundedInt(params.get('pageLimit'), 12, 1, 50),
    events: boundedInt(params.get('eventLimit'), 10, 1, 50),
    countries: boundedInt(params.get('countryLimit'), 20, 1, 50),
  })
  const sourceLimit = boundedInt(params.get('sourceLimit'), 10, 1, 50)

  // Each pass is independent and each failure is reported rather than swallowed
  // as a zero: analytics_events is absent on any database where migration 0007
  // was never applied, and the page-view half of the panel has to keep working.
  const errors: Record<string, string> = {}
  const first = async (name: string, query: { sql: string; params: unknown[] }) => {
    try {
      return await context.db.first<Record<string, unknown>>(query.sql, query.params)
    } catch (error) {
      errors[name] = error instanceof Error ? error.message : String(error)
      return null
    }
  }
  const all = async (name: string, query: { sql: string; params: unknown[] }): Promise<Record<string, unknown>[]> => {
    try {
      return await context.db.all<Record<string, unknown>>(query.sql, query.params)
    } catch (error) {
      errors[name] = error instanceof Error ? error.message : String(error)
      return []
    }
  }

  const [pageTotals, daily, pages, sources, countries, eventTotals, eventNames, visitorRow] = await Promise.all([
    first('pageTotals', queries.pageTotals),
    all('daily', queries.daily),
    all('pages', queries.pages),
    all('sources', queries.sources),
    all('countries', queries.countries),
    first('eventTotals', queries.eventTotals),
    all('eventNames', queries.eventNames),
    first('visitors', queries.visitors),
  ])

  return json(buildOverview({
    range,
    pageTotals,
    daily,
    pages,
    sources,
    countries,
    eventTotals,
    eventNames,
    visitors: visitorRow,
    sourceLimit,
    errors,
    generatedAt: nowIso(),
  }), 200, headers)
}

async function handleChanges(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const since = parseSince(context.url.searchParams.get('since'), new Date())
  if (!since) return json({ error: 'invalid_since' }, 400, headers)
  const tables = resolveChangeTables(context.url.searchParams.get('tables'))
  const limit = boundedInt(context.url.searchParams.get('limit'), 200, 1, 500)
  const changes: Record<string, unknown[]> = {}
  const counts: Record<string, number> = {}
  const errors: Record<string, string> = {}
  for (const table of tables) {
    const query = changesQuery(table, since, limit)
    if (!query) continue
    try {
      const rows = await context.db.all<Record<string, unknown>>(query.sql, query.params)
      changes[table] = rows
      counts[table] = rows.length
    } catch (error) {
      errors[table] = error instanceof Error ? error.message : String(error)
    }
  }
  return json({ now: nowIso(), since, tables, changes, counts, errors }, 200, headers)
}

async function sha256Buffer(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function handleStorageMigrate(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const mediaStore = mediaBucket(context.env)
  if (!mediaStore || !context.env.SUPABASE_URL || !context.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'storage_migration_not_configured' }, 503, headers)
  }

  let body: Record<string, unknown>
  try { body = await readJson(context.request) } catch { return json({ error: 'invalid_json' }, 400, headers) }
  const bucket = typeof body.bucket === 'string' ? body.bucket.trim() : ''
  const prefix = typeof body.prefix === 'string' ? body.prefix.trim() : ''
  const limit = boundedInt(String(body.limit ?? 25), 25, 1, 100)
  const offset = boundedInt(String(body.offset ?? 0), 0, 0, 1_000_000)
  if (!bucket) return json({ error: 'bucket_required' }, 400, headers)

  const listResponse = await fetch(`${context.env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${context.env.SUPABASE_SERVICE_ROLE_KEY}`,
      apikey: context.env.SUPABASE_SERVICE_ROLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefix, limit, offset, sortBy: { column: 'name', order: 'asc' } }),
  })
  if (!listResponse.ok) return json({ error: 'source_list_failed', status: listResponse.status }, 502, headers)
  const listed = await listResponse.json() as Array<{ name: string; id?: string; metadata?: { mimetype?: string; size?: number } }>

  const migrated: string[] = []
  const skipped: string[] = []
  const errors: string[] = []
  for (const item of listed) {
    if (!item?.name) continue
    const sourceKey = prefix ? `${prefix.replace(/\/$/, '')}/${item.name}` : item.name
    const existing = await context.db.first<{ id: string }>('SELECT id FROM media_objects WHERE source_bucket = ? AND source_key = ?', [bucket, sourceKey])
    if (existing) { skipped.push(sourceKey); continue }
    try {
      const objectResponse = await fetch(`${context.env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(bucket)}/${sourceKey.split('/').map(encodeURIComponent).join('/')}`, {
        headers: { Authorization: `Bearer ${context.env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: context.env.SUPABASE_SERVICE_ROLE_KEY },
      })
      if (!objectResponse.ok) throw new Error(`source object failed: ${objectResponse.status}`)
      const buffer = await objectResponse.arrayBuffer()
      const key = `migrated/${bucket}/${sourceKey}`
      const contentType = item.metadata?.mimetype || objectResponse.headers.get('content-type') || 'application/octet-stream'
      await mediaStore.put(key, buffer, { httpMetadata: { contentType } })
      const publicBase = context.env.MEDIA_PUBLIC_BASE_URL?.replace(/\/$/, '')
      const publicUrl = publicBase ? `${publicBase}/${key}` : `r2://${key}`
      await context.db.run(
        `INSERT INTO media_objects (id, source_bucket, source_key, r2_key, public_url, content_type, size_bytes, sha256, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), bucket, sourceKey, key, publicUrl, contentType, buffer.byteLength, await sha256Buffer(buffer), admin.id],
      )
      migrated.push(sourceKey)
    } catch (error) {
      errors.push(`${sourceKey}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return json({ migrated, skipped, errors, nextOffset: offset + listed.length, listed: listed.length }, 200, headers)
}

async function handleReconcile(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const metrics = await context.db.first<Record<string, unknown>>(`
    SELECT
      (SELECT COUNT(*) FROM properties) AS properties_count,
      (SELECT COUNT(*) FROM experiences) AS experiences_count,
      (SELECT COUNT(*) FROM blog_posts) AS blog_posts_count,
      (SELECT COUNT(*) FROM bookings) AS bookings_count,
      (SELECT COUNT(*) FROM guests) AS guests_count,
      (SELECT COUNT(*) FROM users) AS users_count,
      (SELECT COALESCE(SUM(total_price),0) FROM bookings) AS booking_total_price,
      (SELECT COALESCE(SUM(amount),0) FROM accounting_invoices WHERE type = 'owner') AS owner_invoice_amount,
      (SELECT COUNT(*) FROM accounting_invoices WHERE type = 'owner') AS owner_invoice_count,
      (SELECT COALESCE(SUM(amount),0) FROM accounting_expenses) AS accounting_expense_amount,
      (SELECT COUNT(*) FROM accounting_expenses) AS accounting_expense_count,
      (SELECT COALESCE(SUM(amount),0) FROM accounting_payouts) AS accounting_payout_amount,
      (SELECT COUNT(*) FROM accounting_payouts) AS accounting_payout_count,
      (SELECT COUNT(*) FROM media_objects) AS media_objects_count
  `)
  const bookingStatus = await context.db.all<Record<string, unknown>>(
    'SELECT status, COUNT(*) AS count, COALESCE(SUM(total_price),0) AS total_price FROM bookings GROUP BY status ORDER BY status',
  )
  const bookingPaymentStatus = await context.db.all<Record<string, unknown>>(
    'SELECT payment_status, COUNT(*) AS count, COALESCE(SUM(total_price),0) AS total_price FROM bookings GROUP BY payment_status ORDER BY payment_status',
  )
  const invoiceTypes = await context.db.all<Record<string, unknown>>(
    'SELECT type, status, COUNT(*) AS count, COALESCE(SUM(amount),0) AS amount FROM accounting_invoices GROUP BY type, status ORDER BY type, status',
  )
  const ledger = await context.db.first<Record<string, unknown>>(`
    SELECT
      (SELECT COUNT(*) FROM accounting_invoices i
        WHERE i.type = 'owner' AND i.owner_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM accounting_expenses e WHERE e.invoice_id = i.id)) AS owner_invoices_without_expense,
      (SELECT COUNT(*) FROM accounting_expenses e
        WHERE e.invoice_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM accounting_invoices i WHERE i.id = e.invoice_id)) AS expenses_without_invoice,
      (SELECT COUNT(*) FROM accounting_invoices i
        JOIN accounting_expenses e ON e.invoice_id = i.id
        WHERE i.type = 'owner'
          AND (e.amount IS NOT i.amount OR e.owner_id IS NOT i.owner_id
            OR e.house_id IS NOT i.house_id OR e.date IS NOT i.date)) AS ledger_mismatch_count,
      (SELECT COALESCE(SUM(ABS(e.amount - i.amount)),0) FROM accounting_invoices i
        JOIN accounting_expenses e ON e.invoice_id = i.id
        WHERE i.type = 'owner') AS ledger_amount_abs_drift
  `)
  const integrity = await context.db.first<Record<string, unknown>>(`
    SELECT
      (SELECT COUNT(*) FROM bookings b
        LEFT JOIN guests g ON g.id = b.guest_id
        WHERE b.guest_id IS NOT NULL AND g.id IS NULL) AS bookings_missing_guest,
      (SELECT COUNT(*) FROM bookings b
        LEFT JOIN properties p ON p.id = b.property_id
        WHERE b.property_id IS NOT NULL AND p.id IS NULL) AS bookings_missing_property,
      (SELECT COUNT(*) FROM accounting_invoices i
        LEFT JOIN accounting_owners o ON o.id = i.owner_id
        WHERE i.owner_id IS NOT NULL AND i.owner_id <> '' AND o.id IS NULL) AS invoices_missing_owner,
      (SELECT COUNT(*) FROM accounting_expenses e
        LEFT JOIN accounting_owners o ON o.id = e.owner_id
        WHERE e.owner_id IS NOT NULL AND e.owner_id <> '' AND o.id IS NULL) AS expenses_missing_owner
  `)
  return json({
    metrics,
    bookings: { by_status: bookingStatus, by_payment_status: bookingPaymentStatus },
    invoice_types: invoiceTypes,
    ledger,
    integrity,
  }, 200, headers)
}

// ============================================
// Admin user management + password reset (D1)
// ============================================

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

function publicOrigin(context: RouteContext): string {
  const configured = context.env.PUBLIC_ADMIN_ORIGIN
  if (configured) return configured.replace(/\/$/, '')
  const origin = context.request.headers.get('Origin')
  if (origin) return origin.replace(/\/$/, '')
  return context.url.origin
}

async function upsertCredential(
  db: ReturnType<typeof createD1Adapter>,
  userId: string,
  password: string,
): Promise<void> {
  const hash = await hashPassword(password)
  const now = nowIso()
  await db.run(
    `INSERT INTO user_credentials (user_id, password_hash, password_updated_at, failed_attempts, locked_until, created_at, updated_at)
     VALUES (?, ?, ?, 0, NULL, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET password_hash = excluded.password_hash,
       password_updated_at = excluded.password_updated_at, failed_attempts = 0, locked_until = NULL, updated_at = excluded.updated_at`,
    [userId, hash, now, now, now],
  )
}

async function revokeUserSessions(db: ReturnType<typeof createD1Adapter>, userId: string): Promise<void> {
  await db.run('UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [nowIso(), userId])
}

async function issueResetToken(
  context: RouteContext,
  userId: string,
  createdBy: string | null,
): Promise<{ token: string; expiresAt: string }> {
  const token = createSessionToken()
  const tokenHash = await sha256Hex(token)
  const now = nowIso()
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  await context.db.run('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL', [now, userId])
  await context.db.run(
    'INSERT INTO password_reset_tokens (id, user_id, token_hash, created_at, expires_at, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [crypto.randomUUID(), userId, tokenHash, now, expiresAt, createdBy],
  )
  return { token, expiresAt }
}

async function sendResetEmail(env: Env, to: string, resetUrl: string): Promise<boolean> {
  const provider = env.GUEST_PORTAL_EMAIL_PROVIDER ?? 'mailgun'
  const from = env.RESET_FROM_EMAIL ?? env.GUEST_PORTAL_FROM_EMAIL
  const subject = 'Reset your RestNest admin password'
  const text = `Reset your RestNest admin password using this link (valid for 1 hour): ${resetUrl}\nIf you did not request this, you can ignore this email.`
  const html = `<p>Reset your RestNest admin password using the link below:</p><p><a href="${resetUrl}">Set a new password</a></p><p>This link is valid for 1 hour. If you did not request it, you can ignore this email.</p>`
  try {
    if (provider === 'resend') {
      const key = env.RESEND_API_KEY
      if (!key || !from) return false
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
      })
      return response.ok
    }
    const apiKey = env.MAILGUN_API_KEY
    const domain = env.MAILGUN_DOMAIN
    if (!apiKey || !domain || !from) return false
    const region = env.MAILGUN_REGION === 'EU' ? 'api.eu.mailgun.net' : 'api.mailgun.net'
    const body = new FormData()
    body.set('from', from)
    body.set('to', to)
    body.set('subject', subject)
    body.set('text', text)
    body.set('html', html)
    const response = await fetch(`https://${region}/v3/${encodeURIComponent(domain)}/messages`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`api:${apiKey}`)}` },
      body,
    })
    return response.ok
  } catch {
    return false
  }
}

async function handleAdminListUsers(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const rows = await context.db.all<Record<string, unknown>>(
    `SELECT u.id, u.email, u.created_at, u.last_sign_in_at,
       EXISTS(SELECT 1 FROM admin_user_roles r WHERE r.user_id = u.id) AS is_admin,
       EXISTS(SELECT 1 FROM user_credentials c WHERE c.user_id = u.id) AS has_password,
       (SELECT role FROM admin_user_roles r WHERE r.user_id = u.id LIMIT 1) AS admin_role
     FROM users u ORDER BY u.created_at ASC`,
  )
  return json({
    users: rows.map((row) => ({
      id: row.id,
      email: row.email,
      created_at: row.created_at,
      last_sign_in_at: row.last_sign_in_at,
      is_admin: Boolean(row.is_admin),
      has_password: Boolean(row.has_password),
      role: row.admin_role === 'admin' ? 'admin' : 'super_admin',
    })),
  }, 200, headers)
}

async function handleAdminCreateUser(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const role = body.role === 'admin' ? 'admin' : 'super_admin'
  if (!EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400, headers)
  if (password.length < 8) return json({ error: 'password_too_short' }, 400, headers)
  const existing = await context.db.first<{ id: string }>('SELECT id FROM users WHERE lower(email) = ? LIMIT 1', [email])
  if (existing) return json({ error: 'email_taken' }, 409, headers)
  const id = crypto.randomUUID()
  const now = nowIso()
  await context.db.run(
    `INSERT INTO users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at, is_sso_user, is_anonymous, email_change_confirm_status)
     VALUES (?, 'authenticated', 'authenticated', ?, ?, '{"provider":"email","providers":["email"]}', '{}', 0, ?, ?, 0, 0, 0)`,
    [id, email, now, now, now],
  )
  await upsertCredential(context.db, id, password)
  await context.db.run(
    'INSERT OR REPLACE INTO admin_user_roles (user_id, email, role, updated_at) VALUES (?, ?, ?, ?)',
    [id, email, role, now],
  )
  return json({ user: { id, email, role, is_admin: true, has_password: true, created_at: now, last_sign_in_at: null } }, 201, headers)
}

async function handleAdminUpdateUser(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const user = await context.db.first<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = ? LIMIT 1', [id])
  if (!user) return json({ error: 'not_found' }, 404, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const now = nowIso()
  if (typeof body.email === 'string') {
    const email = body.email.trim().toLowerCase()
    if (!EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400, headers)
    const clash = await context.db.first<{ id: string }>('SELECT id FROM users WHERE lower(email) = ? AND id <> ? LIMIT 1', [email, id])
    if (clash) return json({ error: 'email_taken' }, 409, headers)
    await context.db.run('UPDATE users SET email = ?, updated_at = ? WHERE id = ?', [email, now, id])
    await context.db.run('UPDATE admin_user_roles SET email = ?, updated_at = ? WHERE user_id = ?', [email, now, id])
  }
  if (body.role === 'admin' || body.role === 'super_admin') {
    const current = await context.db.first<{ email: string }>('SELECT email FROM users WHERE id = ? LIMIT 1', [id])
    await context.db.run(
      'INSERT OR REPLACE INTO admin_user_roles (user_id, email, role, updated_at) VALUES (?, ?, ?, ?)',
      [id, current?.email ?? '', body.role, now],
    )
  }
  if (typeof body.password === 'string' && body.password.length > 0) {
    if (body.password.length < 8) return json({ error: 'password_too_short' }, 400, headers)
    await upsertCredential(context.db, id, body.password)
    await revokeUserSessions(context.db, id)
  }
  return json({ ok: true }, 200, headers)
}

async function handleAdminDeleteUser(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  if (String(admin.id) === id) return json({ error: 'cannot_delete_self' }, 400, headers)
  await context.db.run('DELETE FROM users WHERE id = ?', [id])
  await context.db.run('DELETE FROM admin_user_roles WHERE user_id = ?', [id])
  return json({ ok: true }, 200, headers)
}

async function handleAdminResetPassword(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const user = await context.db.first<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = ? LIMIT 1', [id])
  if (!user) return json({ error: 'not_found' }, 404, headers)
  const { token, expiresAt } = await issueResetToken(context, id, String(admin.id))
  const base = publicOrigin(context)
  const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`
  const emailed = await sendResetEmail(context.env, String(user.email), resetUrl)
  return json({ token, expiresAt, emailed, resetUrl }, 200, headers)
}

async function handleRequestReset(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const ip = context.request.headers.get('CF-Connecting-IP') || context.request.headers.get('X-Forwarded-For') || 'unknown'
  const allowed = await checkRateLimit(context.db, `reset:ip:${await sha256Hex(ip)}`, 10, 15 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (EMAIL_RE.test(email)) {
    const user = await context.db.first<{ id: string; email: string }>('SELECT id, email FROM users WHERE lower(email) = ? LIMIT 1', [email])
    if (user) {
      const { token } = await issueResetToken(context, String(user.id), 'self')
      const resetUrl = `${publicOrigin(context)}/reset-password?token=${encodeURIComponent(token)}`
      await sendResetEmail(context.env, String(user.email), resetUrl)
    }
  }
  // Always generic to avoid account enumeration.
  return json({ ok: true }, 200, headers)
}

async function handleResetPassword(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const token = typeof body.token === 'string' ? body.token : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!token) return json({ error: 'token_required' }, 400, headers)
  if (password.length < 8) return json({ error: 'password_too_short' }, 400, headers)
  const tokenHash = await sha256Hex(token)
  const row = await context.db.first<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
    'SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ? LIMIT 1',
    [tokenHash],
  )
  if (!row || row.used_at || new Date(String(row.expires_at)) <= new Date()) {
    return json({ error: 'invalid_or_expired_token' }, 400, headers)
  }
  const user = await context.db.first<{ id: string }>('SELECT id FROM users WHERE id = ? LIMIT 1', [row.user_id])
  if (!user) return json({ error: 'invalid_or_expired_token' }, 400, headers)
  await upsertCredential(context.db, String(row.user_id), password)
  await context.db.run('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?', [nowIso(), row.id])
  await revokeUserSessions(context.db, String(row.user_id))
  return json({ ok: true }, 200, headers)
}

// ============================================
// Public site content (D1)
// ============================================

function normalizeSeoSetting(row: Record<string, unknown>): Record<string, unknown> {
  const result = { ...row }
  if (typeof result.noindex === 'number') result.noindex = Boolean(result.noindex)
  if (typeof result.nofollow === 'number') result.nofollow = Boolean(result.nofollow)
  return result
}

async function listSeoSettings(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      'SELECT * FROM seo_settings ORDER BY created_at DESC',
    )
    return jsonMedia(context, { rows: rows.map(normalizeSeoSetting) }, 200, headers)
  } catch (error) {
    return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

function requestIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown'
}

function trimmedString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

async function handleCreateInquiry(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const allowed = await checkRateLimit(context.db, `inquiry:ip:${await sha256Hex(requestIp(context.request))}`, 10, 10 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const name = trimmedString(body.name, 200)
  const email = trimmedString(body.email, 320)
  const type = trimmedString(body.type, 40)
  if (!name || !email || !type) return json({ error: 'missing_required_fields' }, 400, headers)
  if (!EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400, headers)

  let propertyId = trimmedString(body.property_id, 64)
  if (propertyId) {
    const property = await context.db.first<{ id: string }>('SELECT id FROM properties WHERE id = ? LIMIT 1', [propertyId])
    if (!property) propertyId = null
  }
  if (type === 'booking' && !propertyId) return json({ error: 'missing_property_id' }, 400, headers)

  const guestsNumber = Number(body.guests)
  const id = crypto.randomUUID()
  await context.db.run(
    `INSERT INTO inquiries (id, created_at, type, name, email, status, phone, check_in_date, check_out_date, guests, property_id, subject, message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      nowIso(),
      type,
      name,
      email,
      trimmedString(body.status, 20) ?? 'new',
      trimmedString(body.phone, 40),
      trimmedString(body.check_in_date, 32),
      trimmedString(body.check_out_date, 32),
      Number.isFinite(guestsNumber) && guestsNumber > 0 ? Math.trunc(guestsNumber) : null,
      propertyId,
      trimmedString(body.subject, 200),
      trimmedString(body.message, 5000),
    ],
  )
  return json({ success: true, inquiryId: id }, 200, headers)
}

async function handleSubscribe(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const allowed = await checkRateLimit(context.db, `subscribe:ip:${await sha256Hex(requestIp(context.request))}`, 10, 10 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const email = trimmedString(body.email, 320)?.toLowerCase()
  if (!email || !EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400, headers)
  const source = trimmedString(body.source, 60) ?? 'website'
  const now = nowIso()
  await context.db.run(
    `INSERT INTO subscribers (id, created_at, updated_at, email, source, status, metadata)
     VALUES (?, ?, ?, ?, ?, 'active', '{}')
     ON CONFLICT(email) DO UPDATE SET status = 'active', updated_at = excluded.updated_at, source = excluded.source`,
    [crypto.randomUUID(), now, now, email, source],
  )
  return json({ ok: true }, 200, headers)
}

async function handleAnalyticsEvent(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const visitorId = trimmedString(body.visitorId, 64) ?? 'unknown'
  const allowed = await checkRateLimit(context.db, `analytics:${await sha256Hex(visitorId)}`, 60, 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  const eventName = trimmedString(body.eventName, 60)
  const occurredAt = trimmedString(body.occurredAt, 40) ?? nowIso()
  const dedupKey = trimmedString(body.deduplicationKey, 200)
  if (!eventName || !dedupKey) return json({ error: 'missing_required_fields' }, 400, headers)

  const changes = await context.db.run(
    `INSERT INTO analytics_events (id, created_at, event_name, event_version, occurred_at, visitor_id, session_id, page_path, referrer, source, medium, campaign, property_id, article_id, event_properties, consent_state, deduplication_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(deduplication_key) DO NOTHING`,
    [
      crypto.randomUUID(),
      nowIso(),
      eventName,
      Number.isFinite(Number(body.eventVersion)) ? Number(body.eventVersion) : null,
      occurredAt,
      trimmedString(body.visitorId, 64),
      trimmedString(body.sessionId, 64),
      trimmedString(body.pagePath, 512),
      trimmedString(body.referrer, 1024),
      trimmedString(body.source, 120),
      trimmedString(body.medium, 120),
      trimmedString(body.campaign, 120),
      trimmedString(body.propertyId, 64),
      trimmedString(body.articleId, 64),
      JSON.stringify(body.eventProperties ?? {}),
      JSON.stringify(body.consent ?? {}),
      dedupKey,
    ],
  )

  if (eventName === 'page_view' && typeof body.pageView === 'object' && body.pageView) {
    const pageView = body.pageView as Record<string, unknown>
    await context.db.run(
      `INSERT INTO page_views (id, page_path, page_title, entity_type, entity_id, session_id, visitor_id, referrer, user_agent, country, city, viewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        trimmedString(pageView.pagePath, 512) ?? trimmedString(body.pagePath, 512) ?? '/',
        trimmedString(pageView.pageTitle, 300),
        trimmedString(pageView.entityType, 60),
        trimmedString(pageView.entityId, 64),
        trimmedString(body.sessionId, 64),
        trimmedString(body.visitorId, 64),
        trimmedString(body.referrer, 1024),
        trimmedString(pageView.userAgent ?? context.request.headers.get('User-Agent'), 300),
        trimmedString(pageView.country ?? context.request.headers.get('CF-IPCountry'), 8),
        null,
        occurredAt,
      ],
    )
  }

  return json({ ok: true, duplicate: changes === 0 }, 202, headers)
}

async function handleAnalyticsConsent(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const identifier = trimmedString(body.visitorId, 64)
  if (!identifier) return json({ error: 'visitor_required' }, 400, headers)
  const allowed = await checkRateLimit(context.db, `consent:${await sha256Hex(identifier)}`, 10, 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  const now = nowIso()
  const analyticsAllowed = body.analytics === true
  await context.db.run(
    `INSERT INTO analytics_consent (consent_identifier, consent_categories, policy_version, consented_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(consent_identifier) DO UPDATE SET consent_categories = excluded.consent_categories,
       policy_version = excluded.policy_version, consented_at = excluded.consented_at, updated_at = excluded.updated_at`,
    [
      identifier,
      JSON.stringify({ analytics: analyticsAllowed }),
      trimmedString(body.policyVersion, 40),
      analyticsAllowed ? now : null,
      now,
    ],
  )
  return json({ ok: true, policyVersion: body.policyVersion ?? null }, 202, headers)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (!env.DB) return json({ error: 'd1_binding_missing' }, 503, headers)

    const db = createD1Adapter(env.DB)
    const url = new URL(request.url)
    const context: RouteContext = { request, env, url, db }

    // RN-S1: a mutating request that arrives with an admin session cookie must
    // present an allowlisted Origin. This runs before routing, so every /admin/*,
    // /auth/* and /api/ write is covered without touching 20 handlers.
    const csrf = csrfViolation(request, allowedOrigins(env))
    if (csrf) {
      return json({ error: 'csrf_blocked', reason: csrf }, 403, headers)
    }

    try {
      if (url.pathname === '/health') {
        return json({ ok: true, service: 'restnest-staging-api', environment: env.ENVIRONMENT ?? 'unset' }, 200, headers)
      }

      if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/media/')) {
        return await handleMediaObject(context, url.pathname.slice('/media/'.length))
      }

      if (url.pathname === '/auth/login' && request.method === 'POST') return await handleLogin(context)
      if (url.pathname === '/auth/logout' && request.method === 'POST') return await handleLogout(context)
      if (url.pathname === '/auth/me' && request.method === 'GET') return await handleMe(context)
      if (url.pathname === '/auth/request-reset' && request.method === 'POST') return await handleRequestReset(context)
      if (url.pathname === '/auth/reset-password' && request.method === 'POST') return await handleResetPassword(context)

      if (url.pathname === '/guest/request-code' && request.method === 'POST') return await handleGuestRequestCode(context)
      if (url.pathname === '/guest/verify' && request.method === 'POST') return await handleGuestVerify(context)

      if (url.pathname === '/api/tables' && request.method === 'GET') {
        const tables: Record<string, number | { error: string }> = {}
        for (const table of PUBLIC_TABLES) {
          try {
            const row = await db.first<{ count: number }>(`SELECT COUNT(*) AS count FROM "${table}"`)
            tables[table] = row?.count ?? 0
          } catch (error) {
            tables[table] = { error: error instanceof Error ? error.message : 'query failed' }
          }
        }
        return json({ tables }, 200, headers)
      }

      if (url.pathname === '/api/properties' && request.method === 'GET') return await listProperties(context)
      if (url.pathname.startsWith('/api/properties/') && url.pathname.endsWith('/access') && request.method === 'POST') {
        const slug = decodeURIComponent(url.pathname.replace('/api/properties/', '').replace(/\/access$/, ''))
        return await handlePropertyAccessVerify(context, slug)
      }
      if (url.pathname.startsWith('/api/properties/') && request.method === 'GET') {
        const slug = decodeURIComponent(url.pathname.replace('/api/properties/', ''))
        return await getPropertyDetail(context, slug)
      }

      if (url.pathname === '/admin/properties' && request.method === 'POST') return await handleCreateProperty(context)
      if (url.pathname.startsWith('/admin/properties/') && url.pathname.endsWith('/password') && request.method === 'POST') {
        const id = decodeURIComponent(url.pathname.replace('/admin/properties/', '').replace(/\/password$/, ''))
        return await handleSetPropertyPassword(context, id)
      }
      if (url.pathname.startsWith('/admin/properties/') && request.method === 'PATCH') {
        const id = decodeURIComponent(url.pathname.replace('/admin/properties/', ''))
        return await handleUpdateProperty(context, id)
      }

      if (url.pathname === '/admin/media' && request.method === 'GET') return await handleMediaList(context)
      if (url.pathname === '/admin/media' && request.method === 'POST') return await handleMediaUpload(context)

      if (url.pathname === '/admin/storage/migrate' && request.method === 'POST') return await handleStorageMigrate(context)
      if (url.pathname === '/admin/reconcile' && request.method === 'GET') return await handleReconcile(context)
      if (url.pathname === '/admin/changes' && request.method === 'GET') return await handleChanges(context)
      if (url.pathname === '/admin/counts' && request.method === 'GET') return await handleAdminCounts(context)
      if (url.pathname === '/admin/analytics/overview' && request.method === 'GET') return await handleAdminAnalyticsOverview(context)
      if (url.pathname === '/admin/users' && request.method === 'GET') return await handleAdminListUsers(context)
      if (url.pathname === '/admin/users' && request.method === 'POST') return await handleAdminCreateUser(context)
      if (url.pathname.startsWith('/admin/users/') && url.pathname.endsWith('/reset-password') && request.method === 'POST') {
        return await handleAdminResetPassword(context, decodeURIComponent(url.pathname.replace('/admin/users/', '').replace(/\/reset-password$/, '')))
      }
      if (url.pathname.startsWith('/admin/users/') && request.method === 'PATCH') {
        return await handleAdminUpdateUser(context, decodeURIComponent(url.pathname.replace('/admin/users/', '')))
      }
      if (url.pathname.startsWith('/admin/users/') && request.method === 'DELETE') {
        return await handleAdminDeleteUser(context, decodeURIComponent(url.pathname.replace('/admin/users/', '')))
      }
      if (url.pathname.startsWith('/admin/rows/')) {
        const rest = decodeURIComponent(url.pathname.replace('/admin/rows/', ''))
        const [table, id] = rest.split('/')
        if (request.method === 'GET' && !id) return await handleAdminRows(context, table)
        if (request.method === 'POST' && !id) return await handleAdminCreateRow(context, table)
        if (request.method === 'PATCH' && id) return await handleAdminUpdateRow(context, table, id)
        if (request.method === 'DELETE' && id) return await handleAdminDeleteRow(context, table, id)
      }

      if (url.pathname === '/admin/bookings' && request.method === 'GET') return await listBookings(context)

      if (url.pathname === '/admin/accounting/invoices' && request.method === 'GET') return await listInvoices(context)
      if (url.pathname === '/admin/accounting/invoices' && request.method === 'POST') return await createInvoice(context)
      if (url.pathname.startsWith('/admin/accounting/invoices/') && request.method === 'PATCH') {
        return await updateInvoice(context, decodeURIComponent(url.pathname.replace('/admin/accounting/invoices/', '')))
      }
      if (url.pathname.startsWith('/admin/accounting/invoices/') && request.method === 'DELETE') {
        return await deleteInvoice(context, decodeURIComponent(url.pathname.replace('/admin/accounting/invoices/', '')))
      }

      if (url.pathname === '/admin/experiences' && request.method === 'POST') return await handleSimpleCreate(context, 'experiences', EXPERIENCE_FIELDS, ['title', 'slug'])
      if (url.pathname.startsWith('/admin/experiences/') && request.method === 'PATCH') return await handleSimpleUpdate(context, 'experiences', EXPERIENCE_FIELDS, decodeURIComponent(url.pathname.replace('/admin/experiences/', '')))

      if (url.pathname === '/admin/blog-posts' && request.method === 'POST') return await handleSimpleCreate(context, 'blog_posts', BLOG_FIELDS, ['title', 'slug'])
      if (url.pathname.startsWith('/admin/blog-posts/') && request.method === 'PATCH') return await handleSimpleUpdate(context, 'blog_posts', BLOG_FIELDS, decodeURIComponent(url.pathname.replace('/admin/blog-posts/', '')))

      if (url.pathname === '/admin/amenities' && request.method === 'POST') return await handleSimpleCreate(context, 'amenities', AMENITY_FIELDS, ['name', 'category'])
      if (url.pathname.startsWith('/admin/amenities/') && request.method === 'PATCH') return await handleSimpleUpdate(context, 'amenities', AMENITY_FIELDS, decodeURIComponent(url.pathname.replace('/admin/amenities/', '')))

      if (url.pathname === '/admin/tenant-content' && request.method === 'POST') return await handleTenantContentUpdate(context)

      if (url.pathname === '/api/experiences' && request.method === 'GET') return await listExperiences(context)
      if (url.pathname.startsWith('/api/experiences/') && request.method === 'GET') return await getExperienceBySlug(context, decodeURIComponent(url.pathname.replace('/api/experiences/', '')))
      if (url.pathname === '/api/blog-posts' && request.method === 'GET') return await listBlogPosts(context)
      if (url.pathname.startsWith('/api/blog-posts/') && request.method === 'GET') return await getBlogPostBySlug(context, decodeURIComponent(url.pathname.replace('/api/blog-posts/', '')))
      if (url.pathname === '/api/locations' && request.method === 'GET') return await listRows(context, 'locations')
      if (url.pathname === '/api/amenities' && request.method === 'GET') return await listRows(context, 'amenities')
      if (url.pathname.startsWith('/api/tenant-content/') && request.method === 'GET') return await getTenantContent(context)
      if (url.pathname === '/api/seo-settings' && request.method === 'GET') return await listSeoSettings(context)
      if (url.pathname === '/api/inquiries' && request.method === 'POST') return await handleCreateInquiry(context)
      if (url.pathname === '/api/subscribers' && request.method === 'POST') return await handleSubscribe(context)
      if (url.pathname === '/api/analytics/events' && request.method === 'POST') return await handleAnalyticsEvent(context)
      if (url.pathname === '/api/analytics/consent' && request.method === 'POST') return await handleAnalyticsConsent(context)

      return json({ error: 'not_found' }, 404, headers)
    } catch (error) {
      return json({ error: 'internal_error', message: error instanceof Error ? error.message : String(error) }, 500, headers)
    }
  },
}
