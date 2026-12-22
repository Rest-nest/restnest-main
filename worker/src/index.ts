import { createD1Adapter } from './adapter'
import type { D1Adapter } from './adapter'
import { buildOverview, mediaInternalHosts, overviewQueries, resolveRange } from './analytics-overview.mjs'
import {
  PROMPT_VERSION,
  PUBLICATION_MAX_ATTEMPTS,
  STALE_JOB_SECONDS,
  acceptedCoverUrl,
  articleRow,
  booleanFlag,
  buildGenerationPayload,
  claimJobQuery,
  claimPublicationJobQuery,
  claimableQueuedCountQuery,
  hasStaleJobQuery,
  hasStalePublicationJobQuery,
  isApprovedUrl,
  isHtmlBody,
  jobIdempotencyKey,
  jobRow,
  jsonList,
  jsonObject,
  markdownToHtml,
  oldestQueuedJob,
  oldestQueuedPublicationJob,
  normalizeDomain,
  parseDraft,
  pickPropertiesForTopic,
  planTransition,
  publicationJobRow,
  publicationQueuedCountQuery,
  reapStaleJobsQuery,
  reapStalePublicationJobsQuery,
  reportOutcomeJobQuery,
  reportPublicationOutcomeQuery,
  selectCoverImage,
  settingsRow,
  terminaliseExhaustedJobQuery,
  text as contentText,
  toJsonText,
  tokenMatches,
  bearerToken,
  autoApproveDecision,
  topicIngestValues,
  topicRow,
  uniqueSlug,
  validateDraft,
  weeklyPlan,
  LIMITS as CONTENT_LIMITS,
} from './content-automation.mjs'
import type { TransitionPlan } from './content-automation.mjs'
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
import { cookieSitePolicy, csrfViolation, parseAllowedOrigins } from './request-security.mjs'
import { fetchSupabaseUser, panelRoleFor, agentDisplayName } from './supabase-bridge.mjs'
import { parseJsonColumns, parseJsonRows } from './row-codec.mjs'
import {
  PUBLIC_PROPERTY_PREDICATE,
  publicPropertyColumnList,
  publicQueryError,
} from './public-rows.mjs'
import {
  DEFAULT_MEDIA_BASE,
  mediaCorsHeaders,
  mediaHostDecision,
  mediaResponseMeta,
  rewriteMediaUrls as rewriteMediaUrlsFrom,
  uploadMediaType,
} from './media-type.mjs'
import {
  d1LimitFailure,
  errorDetail,
} from './d1-error.mjs'
import {
  activityInsert,
  agentCitiesQuery,
  agentListQuery,
  // Aliased: index.ts already imports a buildOverview from analytics-overview.mjs
  // for the content dashboard, and the two must not be confused at a call site.
  buildOverview as buildCrmOverview,
  CITY_OPTIONS,
  clientInsertStatement,
  clientPatchStatement,
  clientRowToApi,
  clientScopeClause,
  coerceClientFields,
  CRM_LIMITS,
  crmAgentQuery,
  firstCallAgentQuery,
  isHoneypotFilled,
  listClientsQuery,
  NOTE_TYPES,
  ownersInsertStatement,
  ownerByEmailQuery,
  OVERVIEW_LIMITS,
  overviewActivitiesQuery,
  overviewClientsQuery,
  parseCityList,
  photographerInsertStatement,
  photographerListQuery,
  photographerUpdateStatement,
  photographersForCity,
  planStageChange,
  planStatusChange,
  routeForCity,
  setFirstCallStatements,
  validateAgentBody,
  validateOwnerEnquiry,
  validatePhotographerBody,
} from './crm.mjs'
import type { Actor, ActivityResult, ClientRow } from './crm.mjs'
import {
  markStageCompleted,
  PIPELINE,
  sanitizeWorkflow,
} from './crm-steps.mjs'

interface RouteContext {
  request: Request
  env: Env
  url: URL
  db: ReturnType<typeof createD1Adapter>
}

// RN-S6: one variable, validated, and no alias. `ALLOWED_ORIGIN` (singular) used
// to be merged in here, which made the grant set depend on whichever of two
// undocumented names a deployer happened to set — measured on the simulation: an
// `ALLOWED_ORIGINS` list that excluded localhost still handed localhost a
// credentialed preflight as soon as the singular name carried it.
//
// The set is memoised per isolate, keyed by the raw string. Besides avoiding a
// parse on every request in a hot path, that keeps the invalid-entry warning to
// once per configuration instead of once per request, and a config change
// (including `wrangler dev --var`) invalidates it.
let originCache: { raw: string; origins: Set<string> } | null = null

function allowedOrigins(env: Env): Set<string> {
  const raw = typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS : ''
  if (originCache && originCache.raw === raw) return originCache.origins
  const parsed = parseAllowedOrigins([raw])
  if (parsed.rejected.length) {
    console.warn(`ALLOWED_ORIGINS: ignoring ${parsed.rejected.length} unusable entr(y/ies): ${parsed.rejected.join(' ')}. `
      + 'An entry must be a bare http(s) origin, e.g. https://staging.restnest.ca')
  }
  originCache = { raw, origins: parsed.origins }
  return parsed.origins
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
// HTML embedded in CMS fields) keeps pointing at the old storage host. Which prefixes
// that covers, and why the order matters, is in `mediaPrefixPairs` (media-type.mjs).
function mediaBase(env?: Env): string {
  return (env?.MEDIA_PUBLIC_BASE_URL || DEFAULT_MEDIA_BASE).replace(/\/$/, '')
}

/** The two variables the rewrite needs, from a deployment's env. */
function mediaRewriteOptions(env?: Env) {
  return { publicBase: mediaBase(env), mediaHost: env?.MEDIA_HOST }
}

// RN-S5's last half, step 2: the prefix list and its ordering now live in
// media-type.mjs so `scripts/media-host.test.mjs` can run the rollback case instead of
// reading this file for it. `rewriteMediaUrls` is the same function, with the env
// unpacking left here because `mediaBase` is this file's.
function rewriteMediaUrls(payload: string, env?: Env): string {
  return rewriteMediaUrlsFrom(payload, mediaRewriteOptions(env))
}

function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

// Same as json() but points any stored media URL at the R2 media route — see
// `mediaPrefixPairs` for which hosts that now covers. Used by handlers whose payload
// contains CMS content or image URLs.
function jsonMedia(context: RouteContext, data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(rewriteMediaUrls(JSON.stringify(data), context.env), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

/**
 * `HeadersInit` flattened to a plain object.
 *
 * `json()` spreads its headers argument, and spreading a `Headers` instance yields
 * nothing, so a helper that tried to add `Retry-After` on top of an existing CORS answer
 * would drop the CORS answer instead. Every caller today passes the plain object
 * `corsHeaders()` returns, so this is a guard rather than a fix — but it is the kind that
 * costs nothing and fails loudly in a test rather than quietly in a browser.
 */
function headerObject(headers: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {}
  if (headers instanceof Headers) {
    headers.forEach((value, key) => { out[key] = value })
  } else if (Array.isArray(headers)) {
    for (const [key, value] of headers) out[key] = value
  } else if (headers) {
    Object.assign(out, headers)
  }
  return out
}

/**
 * The answer for a D1 daily-limit failure, or `null` when the failure is not one.
 *
 * Three things happen together, each answering something the 2026-12-13 event proved
 * missing:
 *
 *   - a distinct code, because `query_failed` said the same thing for an exhausted
 *     allowance and for a dropped table, and only the Cloudflare dashboard could tell them
 *     apart — which is to say, only the operator with the token could;
 *   - 503 with `Retry-After`, because the condition is temporary and the documented
 *     counters reset at midnight UTC, whereas a 500 reads as our own bug and invites a
 *     client to retry immediately and forever;
 *   - `console.error`, because the platform captures it, and during the event the real D1
 *     text existed nowhere else.
 *
 * `detail` is the RN-S2 switch: an admin route may see what D1 said, an anonymous public
 * route may not. The code itself is not schema detail — it names no table and no column —
 * so both sides get it, which is the whole point: a reader on the public site can now tell
 * "RestNest is out of allowance" from "RestNest is broken".
 *
 * Returns `null` rather than a response for anything the classifier does not recognise, so
 * an unrecognised failure keeps today's shape. See src/d1-error.mjs for why failing closed
 * is the safe direction here.
 */
function databaseLimitResponse(headers: HeadersInit, error: unknown, options: { detail: boolean }): Response | null {
  const failure = d1LimitFailure(error, options)
  if (!failure) return null
  console.error('[restnest] D1 daily limit exceeded:', failure.detail)
  return json(failure.body, failure.status, {
    ...headerObject(headers),
    'Retry-After': String(failure.retryAfterSeconds),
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

// The Supabase session bridge (D-023, extended for Owner CRM by D-024): the admin
// SPA sends its Supabase access token here; the Worker verifies the session
// server-side against Supabase Auth (anon key only - no service key, D-020 holds)
// and checks the owner-set app_metadata claim. On success it mirrors the verified
// user into the local users table and mints the normal session cookie, so every
// downstream panel route keeps its existing session gate. The claim decides the
// authority: `super_admin` writes the admin role row, `crm_agent` writes a plain
// user plus a crm_agents row and no admin role. No claim (or no configured
// Supabase host) answers 403/503 - fail-closed. The seeded password login stays
// as the hidden break-glass (D-023).
async function handleBridge(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const supabaseUrl = String(context.env.SUPABASE_URL ?? '')
  const anonKey = String(context.env.SUPABASE_ANON_KEY ?? '')
  if (!supabaseUrl || !anonKey) return json({ error: 'bridge_unconfigured' }, 503, headers)

  const ip = context.request.headers.get('CF-Connecting-IP') || context.request.headers.get('X-Forwarded-For') || 'unknown'
  const ipHash = await sha256Hex(ip)
  const allowed = await checkRateLimit(context.db, `bridge:ip:${ipHash}`, 20, 15 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)

  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const token = typeof body.supabaseToken === 'string' ? body.supabaseToken : ''
  if (!token) return json({ error: 'token_required' }, 400, headers)

  const remote = await fetchSupabaseUser(fetch, supabaseUrl, anonKey, token)
  const panelRole = remote ? panelRoleFor(remote) : null
  if (!remote || !panelRole) return json({ error: 'panel_denied' }, 403, headers)

  const remoteId = typeof remote.id === 'string' && remote.id ? remote.id : ''
  const remoteEmail = typeof remote.email === 'string' ? remote.email.trim().toLowerCase() : ''
  if (!remoteId || !remoteEmail) return json({ error: 'panel_denied' }, 403, headers)

  const metaData = JSON.stringify(remote.app_metadata ?? null)
  const userData = JSON.stringify(remote.user_metadata ?? null)
  if (panelRole === 'super_admin') {
    await context.db.run(
      `INSERT INTO users (id, email, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, last_sign_in_at)
       VALUES (?, ?, 'admin', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET email = excluded.email, last_sign_in_at = excluded.last_sign_in_at`,
      [remoteId, remoteEmail, metaData, userData, nowIso(), nowIso(), nowIso()],
    )
    await context.db.run(
      `INSERT INTO admin_user_roles (user_id, email, role, updated_at)
       VALUES (?, ?, 'super_admin', ?)
       ON CONFLICT(user_id) DO UPDATE SET email = excluded.email`,
      [remoteId, remoteEmail, nowIso()],
    )
  } else {
    // An Owner CRM agent: a plain user with a crm_agents row and no admin role,
    // which is exactly the shape /auth/me and requireCrmUser scope as an agent.
    await context.db.run(
      `INSERT INTO users (id, email, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, last_sign_in_at)
       VALUES (?, ?, 'authenticated', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET email = excluded.email, last_sign_in_at = excluded.last_sign_in_at`,
      [remoteId, remoteEmail, metaData, userData, nowIso(), nowIso(), nowIso()],
    )
    // The claim is authoritative in both directions. An account the owner moved
    // from super_admin to crm_agent loses the role row here, so a downgraded
    // claim cannot keep admin authority through stale data. Revoking the other
    // direction (admin -> agent rows are never deleted) is deliberate: an agent
    // row carries pipeline history.
    await context.db.run('DELETE FROM admin_user_roles WHERE user_id = ?', [remoteId])
    const existingAgent = await context.db.first<{ id: string; is_active: number }>(
      'SELECT id, is_active FROM crm_agents WHERE user_id = ? LIMIT 1',
      [remoteId],
    )
    if (!existingAgent) {
      // Cities stay empty until an admin assigns them, so a newly authorized
      // login sees an unassigned queue rather than the whole pipeline.
      await context.db.run(
        'INSERT INTO crm_agents (id, user_id, display_name, email, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
        [crypto.randomUUID(), remoteId, agentDisplayName(remote, remoteEmail), remoteEmail, nowIso(), nowIso()],
      )
    } else {
      // is_active is left alone: an admin who deactivated an agent stays decisive.
      await context.db.run(
        'UPDATE crm_agents SET email = ?, updated_at = ? WHERE id = ?',
        [remoteEmail, nowIso(), existingAgent.id],
      )
    }
  }

  const user = await context.db.first<Record<string, unknown>>(
    'SELECT id, email, role, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, last_sign_in_at FROM users WHERE id = ? LIMIT 1',
    [remoteId],
  )
  if (!user) return json({ error: 'bridge_failed' }, 500, headers)

  const sessionToken = createSessionToken()
  const tokenHash = await sha256Hex(sessionToken)
  await context.db.run(
    `INSERT INTO auth_sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, ip_hash, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), remoteId, tokenHash, nowIso(), sessionExpiryIso(), nowIso(), ipHash, context.request.headers.get('User-Agent')],
  )

  const response = json({ user: safeUser(user) }, 200, headers)
  response.headers.append('Set-Cookie', sessionCookie(sessionToken, sessionTtlSeconds(), cookieSitePolicy(context.request)))
  return response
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
  // Owner CRM identity, additive alongside `user`: the SPA's getAdminRole reads
  // this to tell an agent (a plain user with a crm_agents row, no admin role)
  // from a full admin. An inactive agent row reports no CRM access.
  const agentStmt = crmAgentQuery(String(user.id))
  const agent = await context.db.first<{ id: string; is_active: number }>(agentStmt.sql, agentStmt.params)
  let crm: { agentId: string | null; cities: string[] } = { agentId: null, cities: [] }
  if (agent && agent.is_active) {
    const citiesStmt = agentCitiesQuery(String(agent.id))
    const cityRows = await context.db.all<{ city: string }>(citiesStmt.sql, citiesStmt.params)
    crm = { agentId: String(agent.id), cities: cityRows.map((row) => row.city) }
  }
  return json({ user: { ...user, is_admin: admin }, crm }, 200, headers)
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

// Relations are attached in one place so the public and admin property routes
// cannot drift apart: a page that reads `property_images` must find the same
// shape from whichever endpoint it is allowed to call.
async function withPropertyRelations(
  context: RouteContext,
  rows: Record<string, unknown>[],
  include: string,
): Promise<Record<string, unknown>[]> {
  return Promise.all(rows.map(async (row) => {
    const property = normalizeProperty(row) as Record<string, unknown>
    if (include.includes('images')) property.property_images = await fetchPropertyImages(context.db, row.id)
    if (include.includes('amenities')) property.property_amenities = await fetchPropertyAmenities(context.db, row.id)
    return property
  }))
}

async function listProperties(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const include = context.url.searchParams.get('include') || 'images'
  try {
    // RN-S3: an anonymous caller sees public columns of published, unhidden rows
    // only. `SELECT *` with no predicate used to ship owner contacts, street
    // addresses, Draft listings and properties deliberately kept off the site.
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT ${publicPropertyColumnList()} FROM properties
        WHERE ${PUBLIC_PROPERTY_PREDICATE}
        ORDER BY display_order ASC, created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    const normalized = await withPropertyRelations(context, rows, include)
    return jsonMedia(context, { rows: normalized, limit, offset }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json(publicQueryError(), 500, headers)
  }
}

async function getPropertyDetail(context: RouteContext, slug: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  if (!slug) return json({ error: 'slug_required' }, 400, headers)
  try {
    // Same gate as the list, and a Draft or hidden slug answers 404 rather than
    // 403 — confirming that a private slug exists is itself the answer.
    const row = await context.db.first<Record<string, unknown>>(
      `SELECT ${publicPropertyColumnList()} FROM properties
        WHERE slug = ? AND ${PUBLIC_PROPERTY_PREDICATE} LIMIT 1`,
      [slug],
    )
    if (!row) return json({ error: 'not_found' }, 404, headers)
    const property = normalizeProperty(row) as Record<string, unknown>
    property.property_images = await fetchPropertyImages(context.db, row.id)
    property.property_amenities = await fetchPropertyAmenities(context.db, row.id)
    return jsonMedia(context, { row: property }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json(publicQueryError(), 500, headers)
  }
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

// The public blog routes used to return every row in blog_posts regardless of
// status, which put the two 'Draft' posts already in D1 on the live staging blog.
// That was harmless while only humans wrote posts; the automation pipeline creates
// a Draft row for every generated article, so unpublished AI copy becomes routine
// and the read side has to filter (RN-S28).
function isPublishedPost(row: Record<string, unknown>): boolean {
  return String(row.status ?? '').trim().toLowerCase() === 'published'
}

async function isContentAdmin(context: RouteContext): Promise<boolean> {
  try {
    const user = await getSessionUser(context.db, context.request)
    if (!user) return false
    return await isAdmin(context.db, user.id)
  } catch {
    return false
  }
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
    return databaseLimitResponse(headers, error, { detail: false }) ?? json(publicQueryError(), 500, headers)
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
  const includeDrafts = await isContentAdmin(context)
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT * FROM blog_posts
        ${includeDrafts ? '' : `WHERE LOWER(TRIM(COALESCE("status", ''))) = 'published'`}
        ORDER BY publish_date DESC, created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    return jsonMedia(context, { rows: rows.map((row) => normalizeBlogPost(row)), limit, offset, drafts_included: includeDrafts }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json(publicQueryError(), 500, headers)
  }
}

async function getBlogPostBySlug(context: RouteContext, slug: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  if (!slug) return json({ error: 'slug_required' }, 400, headers)
  try {
    const row = await context.db.first<Record<string, unknown>>('SELECT * FROM blog_posts WHERE slug = ? LIMIT 1', [slug])
    // A draft answers 404 rather than 403: confirming that an unpublished slug
    // exists is itself a leak, and the public site has no use for that answer.
    if (row && !isPublishedPost(row) && !(await isContentAdmin(context))) return json({ error: 'not_found' }, 404, headers)
    if (!row) return json({ error: 'not_found' }, 404, headers)
    return jsonMedia(context, { row: normalizeBlogPost(row) }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json(publicQueryError(), 500, headers)
  }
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
    return databaseLimitResponse(headers, error, { detail: false }) ?? json(publicQueryError(), 500, headers)
  }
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

// The admin SPA's property list. `/api/properties` is now the public view —
// published, unhidden rows, public columns — and the manager needs the rest:
// drafts and hidden rows so they can be edited, and the owner and street
// columns so the edit form is not blank. Same relations as the public route
// (via `withPropertyRelations`), so the SPA code that renders images works
// unchanged against either endpoint.
async function handleAdminProperties(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const include = context.url.searchParams.get('include') || 'images'
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT * FROM properties ORDER BY display_order ASC, created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    const normalized = await withPropertyRelations(context, rows, include)
    const total = await context.db.first<{ count: number }>('SELECT COUNT(*) AS count FROM properties')
    // RN-S5's last half, step 3: this route used to return `json()`, which is the
    // single reason the admin panel still loads owner documents and property photos
    // from the legacy host today — 9 response paths were rewritten, the admin reads
    // were not, and `supabase.restnest.ca` still answers so nothing looked broken.
    return jsonMedia(context, { table: 'properties', rows: normalized, total: total?.count ?? 0, limit, offset }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: true })
      ?? json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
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
  // RN-S5: the browser's own MIME string used to be stored verbatim and handed
  // back on read, so an upload declaring text/html became a page on the API
  // origin. The type is decided here and again on read, because the objects
  // already in the bucket predate this line.
  const storedType = uploadMediaType({ declaredType: file.type, key })
  if (!storedType.ok) return json({ error: 'unsupported_media_type', reason: storedType.error }, 415, headers)
  await bucket.put(key, file.stream(), { httpMetadata: { contentType: storedType.contentType } })
  const base = context.env.MEDIA_PUBLIC_BASE_URL?.replace(/\/$/, '')
  const publicUrl = base ? `${base}/${key}` : `r2://${key}`
  const id = crypto.randomUUID()
  // Best-effort catalog write: the object is already stored in R2, so a D1
  // failure (e.g. daily write quota) must not fail the upload.
  try {
    await context.db.run(
      `INSERT INTO media_objects (id, r2_key, public_url, content_type, size_bytes, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, key, publicUrl, storedType.contentType, file.size, admin.id],
    )
  } catch {
    // catalog is advisory; the object URL is still returned below
  }
  return json({ object: { id, key, public_url: publicUrl, content_type: storedType.contentType, size_bytes: file.size } }, 201, headers)
}

/**
 * Runner-gated cover upload for the content engine's image step. The runner holds
 * HUDS_RUNNER_TOKEN, not an admin session, and the browser-facing /admin/media
 * upload requires a signed-in human -- so a generated cover needs its own, narrower
 * door. What it may do is deliberately small: store one raster image under
 * covers/, refuse script-capable types (the same uploadMediaType gate as the admin
 * path) and anything that is not an image, and return the media-host URL the
 * complete handler will accept back (acceptedCoverUrl).
 */
async function handleContentCoverUpload(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied
  const bucket = mediaBucket(context.env)
  if (!bucket) return json({ error: 'media_binding_missing' }, 503, headers)

  const form = await context.request.formData()
  const file = form.get('file')
  if (!(file instanceof File)) return json({ error: 'file_required' }, 400, headers)
  if (file.size > 10 * 1024 * 1024) return json({ error: 'file_too_large' }, 413, headers)

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'cover.png'
  const key = `covers/${crypto.randomUUID()}-${safeName}`
  const storedType = uploadMediaType({ declaredType: file.type, key })
  if (!storedType.ok) return json({ error: 'unsupported_media_type', reason: storedType.error }, 415, headers)
  if (!storedType.contentType.startsWith('image/')) return json({ error: 'cover_must_be_an_image' }, 415, headers)
  await bucket.put(key, file.stream(), { httpMetadata: { contentType: storedType.contentType } })
  const base = context.env.MEDIA_PUBLIC_BASE_URL?.replace(/\/$/, '')
  const publicUrl = base ? `${base}/${key}` : `r2://${key}`
  // Best-effort catalog write, the same advisory contract as the admin upload:
  // the object is already in R2, so a D1 failure must not fail the cover.
  // uploaded_by stays NULL -- the runner is not a users row.
  try {
    await context.db.run(
      `INSERT INTO media_objects (id, r2_key, public_url, content_type, size_bytes, uploaded_by)
       VALUES (?, ?, ?, ?, ?, NULL)`,
      [crypto.randomUUID(), key, publicUrl, storedType.contentType, file.size],
    )
  } catch {
    // catalog is advisory; the object URL is still returned below
  }
  return json({ object: { key, public_url: publicUrl, content_type: storedType.contentType, size_bytes: file.size } }, 201, headers)
}

async function handleMediaList(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const limit = boundedInt(context.url.searchParams.get('limit'), 20, 1, 100)
  const offset = boundedInt(context.url.searchParams.get('offset'), 0, 0, 1_000_000)
  const rows = await context.db.all<Record<string, unknown>>('SELECT * FROM media_objects ORDER BY created_at DESC LIMIT ? OFFSET ?', [limit, offset])
  // `media_objects.public_url` is the one column this Worker *writes* as an absolute
  // URL (`handleMediaUpload`, `handleStorageMigrate`), so it is the row set most likely
  // to outlive a host change if the read path does not rewrite it.
  return jsonMedia(context, { rows, limit, offset }, 200, headers)
}

function mediaBucket(env: Env): R2Bucket | undefined {
  return env.restnest_staging_media ?? env.MEDIA
}

// Handed to a media read on the cookieless host. It exists so that path *cannot*
// reach D1 by accident: a future edit that adds a query to `handleMediaObject` fails
// loudly here instead of quietly making image serving depend on the database.
const mediaOnlyAdapter: D1Adapter = {
  async all() { throw new Error('d1_unavailable_on_media_host') },
  async first() { throw new Error('d1_unavailable_on_media_host') },
  async run() { throw new Error('d1_unavailable_on_media_host') },
  async batch() { throw new Error('d1_unavailable_on_media_host') },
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

  // RN-S5, the half that matters for the 2,115 objects this change did not
  // write: the stored metadata is an input, not an assertion. mediaResponseMeta
  // returns an inline-safe type or `application/octet-stream` with
  // `Content-Disposition: attachment`, so nothing uploaded can be a document on
  // this origin regardless of what its R2 metadata claims.
  const served = mediaResponseMeta({ declaredType: object.httpMetadata?.contentType, key })
  // RN-S5, the CORS half: this handler used to send `Access-Control-Allow-Origin: *`,
  // which let any page on any origin read any object it has a key for. Cross-origin
  // subresources are not gated by CORS, so images and PDF previews are unaffected;
  // the one scriptable read that exists is the admin invoice → Drive sync, and that
  // arrives from an origin already in ALLOWED_ORIGINS. Never '*', never credentials:
  // this origin must not become a credentialed one (RN-S13/RN-S19).
  const mediaCors = mediaCorsHeaders({
    origin: context.request.headers.get('Origin') ?? undefined,
    allowedOrigins: allowedOrigins(context.env),
  })
  const headers = new Headers({
    'Content-Type': served.contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'ETag': `"${object.etag}"`,
    'Content-Length': String(object.size),
    ...mediaCors,
  })
  if (served.disposition) headers.set('Content-Disposition', served.disposition)
  // Harmless for <img> (CSP does not apply to subresources) and binding if these
  // bytes are ever reached as a navigation. Absent only for inline PDFs.
  if (served.csp) headers.set('Content-Security-Policy', served.csp)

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
  // `file_url` is what `InvoicesTab.tsx:177` fetches to copy an invoice into Google
  // Drive, so this response decides the host that scripted read lands on — the one
  // media consumer that is genuinely CORS-gated.
  return jsonMedia(context, { rows, total: total?.count ?? 0, limit, offset }, 200, headers)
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
  // Owner CRM agent profiles are admin-editable (Phase-2 Team UI reuses this).
  // crm_clients is deliberately NOT here: the generic /admin/rows/ route would
  // bypass city scoping and stage gating, so clients go through /crm/* only.
  'crm_agents', 'crm_agent_cities',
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
    // the public API gives it. `jsonMedia` rather than `json` because this one route
    // is how the media managers see `property_images.image_url`,
    // `accounting_invoices.file_url` and `blog_posts.featured_image_url` (step 3).
    return jsonMedia(context, { table, rows: parseJsonRows(table, rows), total: total?.count ?? 0, limit, offset }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: true })
      ?? json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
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
    // The echo goes through the media rewrite like the list read, so the SPA never
    // holds a legacy URL after a save. Consequence worth naming: a subsequent save of
    // that row persists the rewritten absolute URL rather than the legacy prefix, which
    // is exactly what `mediaPrefixPairs` is now able to map back.
    return jsonMedia(context, { ok: true, id, row: parseJsonColumns(table, row) }, 201, headers)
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
    return jsonMedia(context, { ok: true, id, row: parseJsonColumns(table, row) }, 200, headers)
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
    return databaseLimitResponse(headers, error, { detail: true })
      ?? json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
  }
}

// Table inventory, for the migration dashboard only. This route used to answer
// unauthenticated: 37 row counts plus, for any table that errored, the raw D1
// message (RN-S2). The counts are not public facts — they disclose how many
// owners, guests, inquiries and admin roles the staging database holds — and no
// page consumed them, so the fix is the gate rather than a smaller payload. A
// failed table now reports `query_failed` with no detail.
async function handleAdminTables(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const tables: Record<string, number | { error: string }> = {}
  for (const table of PUBLIC_TABLES) {
    try {
      const row = await context.db.first<{ count: number }>(`SELECT COUNT(*) AS count FROM "${table}"`)
      tables[table] = row?.count ?? 0
    } catch (error) {
      // An exhausted allowance fails every table at once, which is a different event from
      // one table being missing; the code says which. Still no detail (RN-S2), and the real
      // text goes to the platform log rather than into the response.
      const failure = d1LimitFailure(error)
      if (failure) console.error('[restnest] D1 daily limit exceeded:', failure.detail)
      tables[table] = { error: failure ? failure.code : 'query_failed' }
    }
  }
  return json({ tables }, 200, headers)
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
    // RN-S5 step 6: the media origin is our own bytes, not a traffic source.
    internalHosts: mediaInternalHosts(context.env),
    errors,
    generatedAt: nowIso(),
  }), 200, headers)
}

// --- Content automation (/admin/content/*) ----------------------------------
//
// These routes belonged to admin-server/, which authenticated a *Supabase* JWT
// and is neither built nor running on this host. The rows they serve now live in
// D1, so the routes live here and the boundary is the same requireAdminUser every
// other admin route uses (there is no RLS in D1 to fall back on). The editorial
// rules -- what may move to which status, what counts as a draft, which sources
// may be cited -- are in content-automation.mjs, where they are unit-tested.
//
// Generation is deliberately not performed here. A Hermes agent run takes
// minutes (the HudsAI nginx gives it 300s), which is longer than a Worker request
// can be relied on, and the Hermes API is bound to loopback on the VPS. So
// /admin/content/generate only queues a job; scripts/content-runner/run-drafts.mjs
// on the VPS claims it, calls Hermes, and posts the text back -- by default the
// OpenAI-compatible endpoint of `hermes proxy` on 127.0.0.1:8645 (RUNNER_MODE=http,
// so the queue-facing process needs none of the Hermes account reach); RUNNER_MODE=cli
// runs the `hermes -z` one-shot instead. The
// Worker parses, validates and stores -- a draft the Worker cannot parse is a
// failed job, not a row.
//
// The runner authenticates with HUDS_RUNNER_TOKEN rather than a session cookie:
// it has no browser, and the CSRF gate in request-security.mjs only applies to
// cookie-bearing writes. An unset token answers 503 instead of accepting
// anything, so a half-configured deploy cannot open a write path.
//
// The content tables stay out of ADMIN_TABLES on purpose. /admin/rows/<table>
// takes arbitrary column writes, and a PATCH that set status='PUBLISHED' would
// walk straight past ADR-004.

const CONTENT_JOB_MAX_ATTEMPTS = 3
// How many exhausted heads one claim poll may retire before giving up and letting the
// next poll continue the cleanup. The poll runs every ~20 seconds, so this drains a
// queue of any length without turning a single claim into an unbounded scan of writes.
const CONTENT_CLAIM_PICKS = 5
// related_property_ids is read here even though the panel does not write it yet:
// a topic pinned to specific homes must generate around them, and the column has
// existed since 0008 with nothing reading it.
const CONTENT_TOPIC_COLUMNS = `"id", "title", "description", "target_keyword", "supporting_keywords",
  "search_intent", "destination", "related_property_ids", "status", "planned_date", "opportunity_score",
  "created_at", "updated_at"`

/**
 * The properties an article may link and borrow a cover from. Deliberately narrow:
 * published, not hidden, not password-gated, and never the owner columns that
 * `SELECT *` would have carried into a prompt or a panel response.
 */
const CONTENT_PROPERTY_COLUMNS = `"id", "slug", "title", "location", "city", "featured_image_url",
  "bedrooms", "max_guests", "is_featured", "display_order"`

function contentPropertyRowsQuery(limit = 60) {
  return {
    sql: `SELECT ${CONTENT_PROPERTY_COLUMNS} FROM "properties"
       WHERE "slug" IS NOT NULL AND TRIM("slug") <> ''
         AND LOWER(TRIM(COALESCE("status", ''))) = 'published'
         AND COALESCE("hidden", 0) = 0
         AND COALESCE("is_password_protected", 0) = 0
       ORDER BY "is_featured" DESC, "display_order" ASC, "created_at" DESC
       LIMIT ?`,
    params: [limit],
  }
}

/**
 * Everything blog_posts.content/featured_image_url/category must hold for a given
 * article, derived in one place so the generation, approve and publish paths cannot
 * drift apart.
 *
 * markdownToHtml belongs here because the engine's contract with the model is
 * Markdown while blog_posts.content has always been HTML: a body published
 * unchanged reached the page as literal "## " text, since ClientBlogPost injects the
 * column with dangerouslySetInnerHTML. A body a human wrote as HTML passes through
 * untouched (isHtmlBody), so hand-authored posts are never rewritten.
 */
async function articlePresentation(context: RouteContext, article: Record<string, unknown>) {
  const query = contentPropertyRowsQuery()
  const rows = await context.db.all<Record<string, unknown>>(query.sql, query.params)
  const topic = article?.topic_id
    ? await context.db.first<Record<string, unknown>>(
      `SELECT "destination", "related_property_ids" FROM "content_topics" WHERE "id" = ? LIMIT 1`,
      [String(article.topic_id)],
    )
    : null
  const properties = pickPropertiesForTopic({ topic: topic ?? {}, rows })
  const body = String(article?.body ?? '')
  const cover = selectCoverImage({
    article: {
      featured_image_url: article?.featured_image_url ?? '',
      title: article?.title ?? '',
      destination: topic?.destination ?? article?.category ?? '',
      body,
    },
    properties,
  })
  return {
    html: markdownToHtml(body, { title: String(article?.title ?? '') }),
    wasHtml: isHtmlBody(body),
    cover,
    properties,
  }
}

const DRAFT_AUTHOR_PLACEHOLDER = 'AI Draft — awaiting human approval'
const PUBLISHED_BYLINE = 'RestNest Team'

/**
 * The R2 key behind a media URL, which is what content_media.storage_key holds.
 * The Worker serves /media/<key>, so stripping the prefix is the whole mapping --
 * and a key, not a URL, is what survives a host change.
 */
function mediaKeyOf(url: string): string {
  const value = String(url ?? '')
  try {
    return decodeURIComponent(new URL(value).pathname.replace(/^\/media\//, '/').replace(/^\//, ''))
  } catch {
    return value.slice(0, 500)
  }
}

/**
 * The byline a reader sees. The placeholder exists to tell the *reviewer* that the
 * copy is machine-made, and it must not survive into a Published row -- the twenty
 * legacy posts all read "RestNest Team". A human who typed their own name in the
 * blog editor keeps it.
 */
function bylineFor(existingAuthor: unknown) {
  const value = contentText(existingAuthor, 120)
  if (!value || value === DRAFT_AUTHOR_PLACEHOLDER) return PUBLISHED_BYLINE
  return value
}

function inPlaceholders(values: unknown[]): string {
  return values.map(() => '?').join(', ')
}

function contentError(context: RouteContext, error: unknown, headers: HeadersInit, label = 'query_failed'): Response {
  // A daily-limit failure outranks the label the caller chose. `write_failed` and
  // `query_failed` both describe the operation that was attempted; neither says that the
  // account ran out of allowance, which is the one thing an operator can act on.
  const limited = databaseLimitResponse(headers, error, { detail: true })
  if (limited) return limited
  return json(
    { error: label, message: error instanceof Error ? error.message : String(error) },
    500,
    headers,
  )
}

async function readContentBody(context: RouteContext, headers: HeadersInit): Promise<Record<string, unknown> | Response> {
  try {
    return await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
}

function contentSettings(db: ReturnType<typeof createD1Adapter>): Promise<Record<string, unknown> | null> {
  return db.first<Record<string, unknown>>(`SELECT * FROM "content_automation_settings" WHERE "id" = 'default'`)
}

async function requireContentRunner(context: RouteContext, headers: HeadersInit): Promise<Response | null> {
  const expected = typeof context.env.HUDS_RUNNER_TOKEN === 'string' ? context.env.HUDS_RUNNER_TOKEN : ''
  if (!expected) return json({ error: 'runner_not_configured' }, 503, headers)
  const provided = bearerToken(context.request.headers.get('Authorization'))
  if (!(await tokenMatches(provided, expected))) return json({ error: 'runner_unauthorized' }, 401, headers)
  return null
}

/**
 * Ask the public Next.js site to drop its cached copy of a post. Only
 * REVALIDATE_API_ORIGIN is honoured -- the admin-server also fell back to
 * NEXT_PUBLIC_SITE_URL, which on a staging box would point a publish at
 * restnest.ca. An unconfigured origin is reported, never guessed at.
 */
async function revalidateBlog(slug: string, env: Env): Promise<Record<string, unknown>> {
  const origin = (env.REVALIDATE_API_ORIGIN || '').replace(/\/+$/, '')
  const secret = env.REVALIDATE_SECRET || ''
  if (!origin || !secret) {
    return { revalidated: false, reason: 'REVALIDATE_API_ORIGIN and REVALIDATE_SECRET are not configured on the Worker' }
  }
  if (!/^[a-z0-9-]+$/.test(slug)) return { revalidated: false, reason: 'unsafe article slug' }
  if (origin.replace(/^https?:\/\//, '').split('/')[0] === 'restnest.ca' && env.ENVIRONMENT !== 'production') {
    // On staging a Worker misconfigured with the production origin must not poke
    // the live site's cache; the production Worker revalidating restnest.ca is the
    // design, not the accident.
    return { revalidated: false, reason: 'refusing to revalidate the production origin from staging' }
  }
  try {
    const response = await fetch(`${origin}/api/revalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-revalidate-secret': secret },
      body: JSON.stringify({ paths: ['/blog', `/blog/${slug}`] }),
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) return { revalidated: false, reason: `revalidate endpoint returned ${response.status}`, response: payload }
    return { revalidated: true, response: payload }
  } catch (error) {
    return { revalidated: false, reason: error instanceof Error ? error.message : 'revalidation request failed' }
  }
}

// --- topics ---

async function handleContentTopics(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const limit = boundedInt(context.url.searchParams.get('limit'), 100, 1, 200)
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT ${CONTENT_TOPIC_COLUMNS} FROM "content_topics" ORDER BY "created_at" DESC LIMIT ?`,
      [limit],
    )
    return json({ topics: rows.map((row) => topicRow(row)) }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers)
  }
}

async function handleCreateTopic(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body

  const title = contentText(body.title, CONTENT_LIMITS.title)
  if (!title) return json({ error: 'title_is_required' }, 400, headers)

  const keywords = (Array.isArray(body.supportingKeywords) ? body.supportingKeywords : [])
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, CONTENT_LIMITS.keywords)

  const now = nowIso()
  const topicId = crypto.randomUUID()
  const settings = settingsRow(await contentSettings(context.db).catch(() => null))
  const approvedDomains = settings?.approved_source_domains ?? []
  const warnings: string[] = []

  try {
    await context.db.batch([
      {
        sql: `INSERT INTO "content_topics" ("id", "title", "description", "target_keyword", "supporting_keywords",
                 "search_intent", "destination", "status", "created_at", "updated_at")
               VALUES (?, ?, ?, ?, ?, ?, ?, 'IDEA', ?, ?)`,
        params: [
          topicId,
          title,
          contentText(body.description, 2000),
          contentText(body.targetKeyword, 200) || null,
          toJsonText(keywords),
          contentText(body.searchIntent, 200) || null,
          contentText(body.destination, 120) || null,
          now,
          now,
        ],
      },
    ])
  } catch (error) {
    return contentError(context, error, headers, 'topic_create_failed')
  }

  const candidates = (Array.isArray(body.sources) ? body.sources : []).slice(0, CONTENT_LIMITS.sources)
  const rows: unknown[][] = []
  for (const candidate of candidates) {
    const source = (candidate && typeof candidate === 'object' ? candidate : {}) as Record<string, unknown>
    const url = (() => {
      try {
        const parsed = new URL(String(source.url || '').trim())
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null
      } catch {
        return null
      }
    })()
    if (!url) {
      warnings.push('A research source was skipped because its URL was invalid.')
      continue
    }
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    // The same helper the generation payload uses to decide what may be cited.
    // Inlining `host.endsWith('.' + domain)` here would let a bare TLD in
    // approved_source_domains admit every second-level host under it.
    const approved = isApprovedUrl(url.toString(), approvedDomains)
    if (!approved) warnings.push(`Source held for review (domain not approved): ${host}`)
    rows.push([
      crypto.randomUUID(),
      topicId,
      contentText(source.title || host, 200) || host,
      url.toString(),
      contentText(source.publisher, 120) || null,
      contentText(source.claimSummary, 1000) || null,
      approved ? 'verified' : 'pending',
      now,
      now,
    ])
  }

  for (const row of rows) {
    try {
      await context.db.run(
        `INSERT INTO "content_research_sources" ("id", "topic_id", "source_title", "source_url", "publisher",
           "claim_summary", "verification_status", "retrieved_at", "created_at")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        row,
      )
    } catch (error) {
      warnings.push('Research sources could not be saved.')
      break
    }
  }

  return json({ topicId, warnings, approvedDomains }, 201, headers)
}

// --- articles ---

async function handleContentArticles(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const limit = boundedInt(context.url.searchParams.get('limit'), 100, 1, 200)
  const status = contentText(context.url.searchParams.get('status'), 40).toUpperCase()
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT a.*, t."title" AS topic_title, t."target_keyword" AS topic_keyword
         FROM "content_articles" a
         LEFT JOIN "content_topics" t ON t."id" = a."topic_id"
        ${status ? 'WHERE a."status" = ?' : ''}
        ORDER BY a."updated_at" DESC LIMIT ?`,
      status ? [status, limit] : [limit],
    )

    const ids = rows.map((row) => row.id).filter((id): id is string => typeof id === 'string')
    let jobs: Record<string, unknown>[] = []
    let reviews: Record<string, unknown>[] = []
    if (ids.length > 0) {
      jobs = await context.db.all<Record<string, unknown>>(
        `SELECT "article_id", "provider", "model", "status" FROM "content_generation_jobs"
          WHERE "article_id" IN (${inPlaceholders(ids)}) ORDER BY "created_at" DESC`,
        ids,
      )
      reviews = await context.db.all<Record<string, unknown>>(
        `SELECT "article_id", "status", "reviewed_at" FROM "content_reviews"
          WHERE "article_id" IN (${inPlaceholders(ids)}) ORDER BY "reviewed_at" DESC`,
        ids,
      )
    }
    const group = (rowsIn: Record<string, unknown>[]) => {
      const map = new Map<string, Record<string, unknown>[]>()
      for (const row of rowsIn) {
        const key = String(row.article_id)
        const bucket = map.get(key) ?? []
        bucket.push(row)
        map.set(key, bucket)
      }
      return map
    }
    const jobMap = group(jobs)
    const reviewMap = group(reviews)

    const articles = rows.map((row) => articleRow({
      ...row,
      jobs: jobMap.get(String(row.id)) ?? [],
      reviews: reviewMap.get(String(row.id)) ?? [],
    }))
    return json({ articles }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers)
  }
}

async function handleContentArticle(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  try {
    const row = await context.db.first<Record<string, unknown>>(
      `SELECT a.*, t."title" AS topic_title, t."target_keyword" AS topic_keyword
         FROM "content_articles" a
         LEFT JOIN "content_topics" t ON t."id" = a."topic_id"
        WHERE a."id" = ? LIMIT 1`,
      [id],
    )
    if (!row) return json({ error: 'article_not_found' }, 404, headers)

    const [jobs, reviews, revisions, sources] = await Promise.all([
      context.db.all<Record<string, unknown>>(
        `SELECT "provider", "model", "status", "prompt_version", "token_usage", "last_error", "created_at", "completed_at"
           FROM "content_generation_jobs" WHERE "article_id" = ? ORDER BY "created_at" DESC LIMIT 10`, [id]),
      context.db.all<Record<string, unknown>>(
        `SELECT "status", "comments", "reviewed_at", "reviewer_id" FROM "content_reviews"
          WHERE "article_id" = ? ORDER BY "reviewed_at" DESC LIMIT 20`, [id]),
      context.db.all<Record<string, unknown>>(
        `SELECT "revision_number", "change_summary", "created_at", "editor_id" FROM "content_article_revisions"
          WHERE "article_id" = ? ORDER BY "revision_number" DESC LIMIT 20`, [id]),
      context.db.all<Record<string, unknown>>(
        `SELECT "source_title", "source_url", "publisher", "claim_summary", "verification_status"
           FROM "content_research_sources" WHERE "article_id" = ? ORDER BY "created_at" ASC LIMIT 20`, [id]),
    ])

    return json({
      article: {
        ...articleRow({ ...row, jobs, reviews }),
        body: row.body ?? '',
        content_article_revisions: revisions,
        content_research_sources: sources,
      },
    }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers)
  }
}

async function handleContentArticleTransition(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body

  const action = contentText(body.action, 40).toLowerCase()
  const reviewerId = String(admin.id ?? '')
  const now = nowIso()
  // D-020: on production the site reads Supabase blog_posts, the Worker holds no
  // Supabase credential, and a publish enqueues a publication job instead of
  // flipping the D1 row itself. Staging keeps the single-request flip.
  const production = String(context.env.ENVIRONMENT ?? '') === 'production'

  try {
    const settings = await contentSettings(context.db)
    if (settings && !booleanFlag(settings.approval_required)) {
      return json({ error: 'ADR-004 requires human approval; settings cannot disable it' }, 409, headers)
    }

    const article = await context.db.first<Record<string, unknown>>(
      `SELECT "id", "title", "slug", "body", "status", "approved_by", "approved_at", "blog_post_id",
         "published_at", "topic_id", "category", "featured_image_url"
         FROM "content_articles" WHERE "id" = ? LIMIT 1`,
      [id],
    )
    if (!article) return json({ error: 'article_not_found' }, 404, headers)

    let plan: TransitionPlan
    try {
      plan = planTransition({
        action,
        article: {
          id: String(article.id),
          title: String(article.title ?? ''),
          slug: String(article.slug ?? ''),
          body: String(article.body ?? ''),
          status: String(article.status ?? ''),
          approved_by: article.approved_by ?? null,
          approved_at: article.approved_at ?? null,
          blog_post_id: article.blog_post_id ?? null,
        },
        reviewerId,
        comments: typeof body.comments === 'string' ? body.comments : '',
        title: typeof body.title === 'string' ? body.title : '',
        body: typeof body.body === 'string' ? body.body : '',
        scheduledAt: typeof body.scheduledAt === 'string' ? body.scheduledAt : '',
        now,
      })
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'transition failed' }, 409, headers)
    }

    const updates: Record<string, unknown> = { ...(plan.updates as Record<string, unknown>), status: plan.to }
    const columns = Object.keys(updates)
    await context.db.run(
      `UPDATE "content_articles" SET ${columns.map((column) => `"${column}" = ?`).join(', ')} WHERE "id" = ?`,
      [...columns.map((column) => updates[column]), id],
    )

    if (plan.review) {
      await context.db.run(
        `INSERT INTO "content_reviews" ("id", "article_id", "reviewer_id", "status", "comments", "reviewed_at")
         VALUES (?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), id, plan.review.reviewerId ?? null, plan.review.status, plan.review.comments, now],
      )
    }

    if (plan.revision) {
      const top = await context.db.first<{ revision_number: number }>(
        `SELECT MAX("revision_number") AS revision_number FROM "content_article_revisions" WHERE "article_id" = ?`,
        [id],
      )
      await context.db.run(
        `INSERT INTO "content_article_revisions" ("id", "article_id", "revision_number", "title", "body", "editor_id",
           "change_summary", "created_at")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          id,
          Number(top?.revision_number ?? 0) + 1,
          plan.revision.title,
          plan.revision.body,
          plan.revision.editor_id ?? reviewerId,
          plan.revision.change_summary,
          now,
        ],
      )
    }

    // Approving creates the blog_posts row in Draft status, so a later human
    // publish has something to flip. Automation never writes this row as
    // Published: only the publish branch below does, and only with approval.
    let blogPostId = article.blog_post_id ? String(article.blog_post_id) : null
    // The row a human edits is Markdown (content_articles.body); the row a reader
    // reads is HTML (blog_posts.content). Both branches below cross that line in the
    // same helper, so an approval and a publish cannot disagree about the format.
    const effective = {
      ...article,
      title: updates.title ?? article.title,
      body: updates.body ?? article.body,
    }
    if (plan.ensureBlogPost && !blogPostId) {
      blogPostId = crypto.randomUUID()
      const presentation = await articlePresentation(context, effective)
      await context.db.run(
        `INSERT INTO "blog_posts" ("id", "created_at", "updated_at", "title", "slug", "excerpt", "content",
           "author", "category", "tags", "featured_image_url", "status", "is_featured", "publish_date")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 0, NULL)`,
        [
          blogPostId,
          now,
          now,
          String(effective.title ?? ''),
          String(article.slug ?? ''),
          String((await context.db.first<{ excerpt: string }>(
            `SELECT "excerpt" FROM "content_articles" WHERE "id" = ?`, [id],
          ))?.excerpt ?? ''),
          presentation.html,
          DRAFT_AUTHOR_PLACEHOLDER,
          contentText(article.category, 120) || 'Guide',
          toJsonText([]),
          presentation.cover?.url ?? null,
        ],
      )
      await context.db.run(`UPDATE "content_articles" SET "blog_post_id" = ? WHERE "id" = ?`, [blogPostId, id])
    }

    let revalidation: Record<string, unknown> | undefined
    if (action === 'publish') {
      if (!blogPostId) return json({ error: 'article_is_not_linked_to_a_blog_post' }, 409, headers)

      if (production) {
        // Enqueue, never flip. The D1 blog_posts row stays Draft until the
        // publication complete handler confirms the Supabase write, so the panel's
        // mirror cannot get ahead of the live site. A second publish click while a
        // job is still queued or running reuses it (the state machine would refuse
        // the transition anyway; this is the idempotency belt).
        const pending = await context.db.first<{ id: string, status: string }>(
          `SELECT "id", "status" FROM "content_publication_jobs"
            WHERE "article_id" = ? AND "status" IN ('queued', 'running')
            ORDER BY "created_at" DESC LIMIT 1`,
          [id],
        )
        if (pending) {
          return json({
            ok: true, articleId: id, status: plan.to, actor: plan.actor, blogPostId,
            publication: { jobId: String(pending.id), status: String(pending.status) },
          }, 200, headers)
        }
        const publicationId = crypto.randomUUID()
        await context.db.run(
          `INSERT INTO "content_publication_jobs" ("id", "article_id", "scheduled_at", "status",
             "attempts", "published_at", "last_error", "idempotency_key", "created_at", "updated_at")
           VALUES (?, ?, ?, 'queued', 0, NULL, NULL, ?, ?, ?)`,
          [publicationId, id, now, `publish-${id}-${now}`, now, now],
        )
        return json({
          ok: true, articleId: id, status: plan.to, actor: plan.actor, blogPostId,
          publication: { jobId: publicationId, status: 'queued' },
        }, 200, headers)
      }

      const presentation = await articlePresentation(context, effective)
      const current = await context.db.first<{ author: string, featured_image_url: string | null }>(
        `SELECT "author", "featured_image_url" FROM "blog_posts" WHERE "id" = ? LIMIT 1`,
        [blogPostId],
      )
      const contentUpdates: Record<string, unknown> = {
        title: updates.title ?? article.title,
        content: presentation.html,
        author: bylineFor(current?.author),
        status: 'Published',
        publish_date: now.slice(0, 10),
        updated_at: now,
      }
      // Only fill a missing cover, never replace one. The generated pick is already
      // on the row from the draft write, so anything different here was set by a
      // person in BlogManager -- and publishing an article is not a licence to
      // repaint the post they chose an image for.
      if (!current?.featured_image_url && presentation.cover?.url) contentUpdates.featured_image_url = presentation.cover.url
      if (article.category) contentUpdates.category = contentText(article.category, 120)
      const contentColumns = Object.keys(contentUpdates)
      await context.db.run(
        `UPDATE "blog_posts" SET ${contentColumns.map((column) => `"${column}" = ?`).join(', ')} WHERE "id" = ?`,
        [...contentColumns.map((column) => contentUpdates[column]), blogPostId],
      )
      await context.db.run(
        `INSERT INTO "content_publication_jobs" ("id", "article_id", "scheduled_at", "status", "attempts",
           "published_at", "idempotency_key", "created_at", "updated_at")
         VALUES (?, ?, ?, 'success', 1, ?, ?, ?, ?)`,
        [crypto.randomUUID(), id, now, now, `publish-${id}-${now}`, now, now],
      )
      revalidation = await revalidateBlog(String(article.slug ?? ''), context.env)
    }

    return json({ ok: true, articleId: id, status: plan.to, actor: plan.actor, blogPostId, revalidation }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'transition_failed')
  }
}

// --- queue ---

async function queueGenerationJob(
  db: ReturnType<typeof createD1Adapter>,
  topic: Record<string, unknown>,
  now: string,
): Promise<{ jobId: string; reused: boolean; status: string }> {
  const key = jobIdempotencyKey(String(topic.id))
  // This predicate and the partial unique index in migrations/0009 are the same
  // rule written twice, and they have to stay equal: the index makes a duplicate
  // *pending* job impossible, and this query is what turns that case into a reuse
  // instead of an insert. A terminal job (success/failed) is outside both, which
  // is what lets a topic be queued again after its draft ended.
  const existing = await db.first<Record<string, unknown>>(
    `SELECT "id", "status" FROM "content_generation_jobs" WHERE "idempotency_key" = ? AND "status" IN ('queued', 'running')
      ORDER BY "created_at" DESC LIMIT 1`,
    [key],
  )
  if (existing) return { jobId: String(existing.id), reused: true, status: String(existing.status) }

  const jobId = crypto.randomUUID()
  try {
    await db.run(
      `INSERT INTO "content_generation_jobs" ("id", "topic_id", "status", "provider", "model", "prompt_version",
         "attempt_count", "idempotency_key", "created_at", "updated_at")
       VALUES (?, ?, 'queued', 'hudsai', ?, ?, 0, ?, ?, ?)`,
      [jobId, String(topic.id), 'hermes-agent', PROMPT_VERSION, key, now, now],
    )
  } catch (error) {
    // Two clicks can both pass the read above before either insert lands. The
    // index is the arbiter, and its answer is the job the other click queued, so
    // the loser returns that id rather than a 500 the panel cannot use.
    const raced = await db.first<Record<string, unknown>>(
      `SELECT "id", "status" FROM "content_generation_jobs" WHERE "idempotency_key" = ? AND "status" IN ('queued', 'running')
        ORDER BY "created_at" DESC LIMIT 1`,
      [key],
    )
    if (!raced) throw error
    return { jobId: String(raced.id), reused: true, status: String(raced.status) }
  }
  if (topic.status === 'IDEA') {
    await db.run(`UPDATE "content_topics" SET "status" = 'PLANNED', "updated_at" = ? WHERE "id" = ?`, [now, String(topic.id)])
  }
  return { jobId, reused: false, status: 'queued' }
}

async function handleContentGenerate(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body

  const topicId = contentText(body.topicId, 60)
  if (!topicId) return json({ error: 'topicId_is_required' }, 400, headers)

  try {
    const topic = await context.db.first<Record<string, unknown>>(
      `SELECT ${CONTENT_TOPIC_COLUMNS} FROM "content_topics" WHERE "id" = ? LIMIT 1`,
      [topicId],
    )
    if (!topic) return json({ error: 'topic_not_found' }, 404, headers)

    const queued = await queueGenerationJob(context.db, topic, nowIso())
    return json({
      ...queued,
      articleId: null,
      warnings: ['The draft is written by the HudsAI runner on the VPS; the panel updates when it posts the result back.'],
    }, queued.reused ? 200 : 202, headers)
  } catch (error) {
    return contentError(context, error, headers, 'enqueue_failed')
  }
}

async function handleContentGenerateWeekly(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  try {
    const settings = settingsRow(await contentSettings(context.db))
    if (!settings?.generation_enabled) return json({ skipped: 'generation disabled', generated: 0 }, 200, headers)

    const weekStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const generated = await context.db.first<{ count: number }>(
      `SELECT COUNT(*) AS count FROM "content_articles" WHERE "source_type" = 'automation' AND "created_at" >= ?`,
      [weekStart],
    )
    const eligible = await context.db.all<Record<string, unknown>>(
      `SELECT ${CONTENT_TOPIC_COLUMNS} FROM "content_topics"
        WHERE "status" IN ('IDEA', 'PLANNED') ORDER BY "created_at" ASC LIMIT 50`,
    )
    const plan = weeklyPlan({
      weeklyTarget: settings?.weekly_target ?? 5,
      generatedThisWeek: Number(generated?.count ?? 0),
      eligibleTopics: eligible.length,
    })
    if (plan.toQueue === 0) return json({ skipped: plan.skipped, generated: 0 }, 200, headers)

    const now = nowIso()
    const results: Record<string, unknown>[] = []
    for (const topic of eligible.slice(0, plan.toQueue)) {
      try {
        const queued = await queueGenerationJob(context.db, topic, now)
        results.push({ topicId: topic.id, jobId: queued.jobId, reused: queued.reused })
      } catch (error) {
        results.push({ topicId: topic.id, error: error instanceof Error ? error.message : 'enqueue failed' })
      }
    }
    return json({
      generated: results.filter((row) => row.jobId && !row.reused).length,
      queued: results.filter((row) => row.jobId).length,
      results,
    }, 202, headers)
  } catch (error) {
    return contentError(context, error, headers, 'weekly_enqueue_failed')
  }
}

async function handleContentJobs(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const limit = boundedInt(context.url.searchParams.get('limit'), 50, 1, 200)
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT j.*, t."title" AS topic_title FROM "content_generation_jobs" j
         LEFT JOIN "content_topics" t ON t."id" = j."topic_id"
        ORDER BY j."created_at" DESC LIMIT ?`,
      [limit],
    )
    const counts: Record<string, number> = { queued: 0, running: 0, success: 0, failed: 0 }
    for (const row of rows) {
      const status = String(row.status)
      counts[status] = (counts[status] ?? 0) + 1
    }
    return json({ jobs: rows.map((row) => jobRow(row)), counts }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers)
  }
}

// --- runner-facing endpoints ---

async function handleContentJobClaim(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied

  const now = nowIso()
  try {
    const olderThan = new Date(Date.now() - STALE_JOB_SECONDS * 1000).toISOString()

    // A runner that died holding a job must not wedge the queue. But the reap is an
    // UPDATE, this endpoint is polled every ~20 seconds (~4,100 writes a day) and the
    // queue is normally empty -- against a D1 free-tier write limit that is
    // account-wide and has already frozen this database once. So ask whether anything
    // is stale before paying for the write; the predicate below is reapStaleJobsQuery's
    // verbatim, which is what makes skipping it safe.
    const staleCheck = hasStaleJobQuery(olderThan)
    if (await context.db.first<{ one: number }>(staleCheck.sql, staleCheck.params)) {
      const stale = reapStaleJobsQuery(now, olderThan, STALE_JOB_SECONDS)
      await context.db.run(stale.sql, stale.params)
    }

    // The head of the queue can be a row that can never be claimed again. Under the
    // old accounting a claim spent an attempt the moment it succeeded, so a claim
    // whose response never reached the runner -- 79 aborted claims in the 24,598 the
    // staging log holds for 2026-12-05 to 12-10, one poll in 311 -- silently burned
    // one of three attempts on a generation that never happened. Three of those leave
    // a `queued` row at the cap, and because the selection is ordered by created_at it
    // starves every healthy job behind it while the panel reports a queue with work in
    // it. Retire it and look again, a bounded number of times so a pathological queue
    // cannot turn one poll into a full scan.
    let retired = 0
    let candidate: { id: string } | null = null
    for (let pick = 0; pick < CONTENT_CLAIM_PICKS; pick += 1) {
      const headQuery = oldestQueuedJob()
      const head = await context.db.first<{ id: string; attempt_count: number | null }>(
        headQuery.sql,
        headQuery.params,
      )
      if (!head) break
      if (Number(head.attempt_count ?? 0) < CONTENT_JOB_MAX_ATTEMPTS) {
        candidate = { id: head.id }
        break
      }
      const exhausted = terminaliseExhaustedJobQuery(head.id, now, CONTENT_JOB_MAX_ATTEMPTS)
      retired += await context.db.run(exhausted.sql, exhausted.params)
    }

    if (!candidate) {
      const countQuery = claimableQueuedCountQuery(CONTENT_JOB_MAX_ATTEMPTS)
      const queued = await context.db.first<{ count: number }>(countQuery.sql, countQuery.params)
      const idle: Record<string, unknown> = { job: null, queued: Number(queued?.count ?? 0) }
      // `retired_exhausted` rides only on the poll that actually retired something, so
      // the ordinary idle body keeps the exact shape the runner sees today.
      if (retired > 0) idle.retired_exhausted = retired
      return json(idle, 200, headers)
    }

    const claim = claimJobQuery(candidate.id, now, CONTENT_JOB_MAX_ATTEMPTS)
    const changes = await context.db.run(claim.sql, claim.params)
    if (changes !== 1) return json({ job: null, reason: 'claim_taken' }, 200, headers)

    const job = await context.db.first<Record<string, unknown>>(
      `SELECT j.*, t."title" AS topic_title FROM "content_generation_jobs" j
         LEFT JOIN "content_topics" t ON t."id" = j."topic_id" WHERE j."id" = ?`,
      [candidate.id],
    )
    const topic = job?.topic_id
      ? await context.db.first<Record<string, unknown>>(
        `SELECT ${CONTENT_TOPIC_COLUMNS} FROM "content_topics" WHERE "id" = ? LIMIT 1`,
        [String(job.topic_id)],
      )
      : null
    if (!topic) {
      await context.db.run(
        `UPDATE "content_generation_jobs" SET "status" = 'failed', "last_error" = 'topic is gone', "updated_at" = ?,
           "completed_at" = ? WHERE "id" = ?`,
        [now, now, candidate.id],
      )
      return json({ job: null, reason: 'topic_missing' }, 200, headers)
    }

    const settings = settingsRow(await contentSettings(context.db)) ?? undefined
    const sources = await context.db.all<Record<string, unknown>>(
      `SELECT "source_title", "source_url", "publisher", "claim_summary", "verification_status"
         FROM "content_research_sources" WHERE "topic_id" = ? AND "verification_status" = 'verified'
        ORDER BY "created_at" ASC LIMIT 20`,
      [String(topic.id)],
    )
    // The property list is part of the prompt, not an afterthought: an article
    // about Kelowna should end with somewhere to book in Kelowna, and the only
    // links it may carry are the ones named here.
    const propertyQuery = contentPropertyRowsQuery()
    const propertyRows = await context.db.all<Record<string, unknown>>(propertyQuery.sql, propertyQuery.params)
    const properties = pickPropertiesForTopic({ topic, rows: propertyRows })
    const prompt = buildGenerationPayload({ topic: topicRow(topic), settings, sources, properties })

    return json({
      job: jobRow(job),
      prompt,
      contract: {
        expects: 'strict JSON with title, excerpt, body, metaTitle, metaDescription',
        body_format: 'Markdown; headings as "##", property links as [Name](/properties/slug)',
        max_body_characters: CONTENT_LIMITS.body,
        stale_after_seconds: STALE_JOB_SECONDS,
        prompt_version: prompt.prompt_version,
        property_urls: prompt.propertyLinks,
      },
    }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'claim_failed')
  }
}

async function handleContentJobComplete(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body

  const now = nowIso()
  try {
    const job = await context.db.first<Record<string, unknown>>(
      `SELECT * FROM "content_generation_jobs" WHERE "id" = ? LIMIT 1`,
      [id],
    )
    if (!job) return json({ error: 'job_not_found' }, 404, headers)
    if (job.status !== 'running') return json({ error: 'job_is_not_running', status: job.status }, 409, headers)

    const raw = typeof body.content === 'string'
      ? body.content
      : typeof (body.draft as Record<string, unknown> | undefined)?.body === 'string'
        ? JSON.stringify(body.draft)
        : ''
    const parsed = parseDraft(raw)
    if (!parsed.ok) {
      // The runner held this job and produced an answer for it, so this is the seam
      // that counts the attempt. attempt_count is read before the increment, hence the
      // +1: the third report is the one that ends the topic, which is what the old
      // claim-time counting produced.
      const attempts = Number(job.attempt_count ?? 0)
      const status = attempts + 1 >= CONTENT_JOB_MAX_ATTEMPTS ? 'failed' : 'queued'
      const outcome = reportOutcomeJobQuery(id, now, contentText(parsed.error, CONTENT_LIMITS.errorText), status)
      await context.db.run(outcome.sql, outcome.params)
      return json({ error: parsed.error, job_status: status, article_written: false }, 422, headers)
    }

    const settings = settingsRow(await contentSettings(context.db)) ?? undefined
    const topic = job.topic_id
      ? await context.db.first<Record<string, unknown>>(
        `SELECT ${CONTENT_TOPIC_COLUMNS} FROM "content_topics" WHERE "id" = ? LIMIT 1`,
        [String(job.topic_id)],
      )
      : null
    const language = settings?.default_language || 'en'
    // validateDraft needs the same list the prompt was given: a link to a property
    // page that does not exist is caught here, while a human is still looking at it,
    // rather than after the post is live.
    const propertyQuery = contentPropertyRowsQuery()
    const knownProperties = pickPropertiesForTopic({
      topic: topic ?? {},
      rows: await context.db.all<Record<string, unknown>>(propertyQuery.sql, propertyQuery.params),
    })
    const validation = validateDraft({
      draft: parsed.draft,
      settings: settings ?? {},
      sources: await context.db.all<Record<string, unknown>>(
        `SELECT "source_url" FROM "content_research_sources" WHERE "topic_id" = ? AND "verification_status" = 'verified'`,
        [String(job.topic_id ?? '')],
      ),
      language,
      properties: knownProperties,
    })

    let slug = uniqueSlug(parsed.draft.title, now.replace(/\D/g, '').slice(-6))
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const taken = await context.db.first<{ one: number }>(
        `SELECT 1 AS one FROM "content_articles" WHERE "slug" = ? LIMIT 1`,
        [slug],
      )
      if (!taken) break
      slug = uniqueSlug(parsed.draft.title, `${Date.now()}${attempt}`.replace(/\D/g, '').slice(-6))
    }

    const articleId = crypto.randomUUID()
    // The brand gate (ADR-004 amendment): production only, with
    // auto_publish_enabled switched on, validation passed and zero blocking
    // warnings. The config-class "no approved source domains" note is
    // tolerated; every other warning still sends the draft to a human.
    const autoApprove = autoApproveDecision({
      passed: validation.passed,
      warnings: validation.warnings,
      autoPublishEnabled: settings?.auto_publish_enabled === true,
      production: context.env.ENVIRONMENT === 'production',
    })
    const finalStatus = autoApprove ? 'APPROVED' : validation.passed ? 'READY_FOR_REVIEW' : 'FAILED_VALIDATION'
    // Every generated article gets a cover. The default is a real photograph of a
    // real home rather than a synthetic scene: the brand forbids stock imagery, and
    // an invented villa is a claim about a property nobody owns. When the runner has
    // an image provider configured it may report a generated cover instead -- but
    // only a URL on the configured media host is accepted, which is the one place
    // the cover upload route stores. Anything else falls back to property
    // photography and the refusal is recorded on the validation report.
    const extraCoverWarnings = []
    const reportedCoverUrl = acceptedCoverUrl(
      body.cover && typeof body.cover === 'object' ? (body.cover as Record<string, unknown>).url : '',
      context.env.MEDIA_PUBLIC_BASE_URL || '',
    )
    const cover = reportedCoverUrl
      ? {
          url: reportedCoverUrl,
          alt: contentText((body.cover as Record<string, unknown>)?.alt, 200) || `${parsed.draft.title} -- a RestNest Journal cover`,
          source: 'runner',
        }
      : selectCoverImage({
          article: { title: parsed.draft.title, body: parsed.draft.body, destination: topic?.destination ?? '' },
          properties: knownProperties,
        })
    if (body.cover && !reportedCoverUrl) {
      extraCoverWarnings.push('cover: the runner-reported cover URL was not on the media host, so property photography was used instead')
    } else if (reportedCoverUrl) {
      extraCoverWarnings.push('cover: generated image accepted; confirm the provider license terms before publishing')
    }
    const coverAttribution = reportedCoverUrl
      ? `Generated cover (${contentText((body.cover as Record<string, unknown>)?.provider, 60) || 'image provider'})`
      : 'RestNest property photography'
    const coverLicense = reportedCoverUrl ? 'generated' : 'owned'
    await context.db.run(
      `INSERT INTO "content_articles" ("id", "topic_id", "title", "slug", "excerpt", "body", "category",
         "target_keyword", "supporting_keywords", "meta_title", "meta_description", "featured_image_url",
         "status", "source_type", "auto_approved",
         "generated_by_job_id", "language", "brand_voice", "image_license", "validation_report",
         "created_at", "updated_at")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'GENERATING', 'automation', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        articleId,
        job.topic_id ?? null,
        parsed.draft.title,
        slug,
        parsed.draft.excerpt,
        parsed.draft.body,
        topic ? contentText(topic.destination, 120) || null : null,
        topic?.target_keyword ?? null,
        toJsonText(jsonList(topic?.supporting_keywords)),
        parsed.draft.meta_title,
        parsed.draft.meta_description,
        cover?.url ?? null,
        autoApprove ? 1 : 0,
        id,
        language,
        settings?.brand_voice ?? null,
        settings?.image_license ?? null,
        toJsonText({
          ...validation.report,
          warnings: [...(validation.report.warnings ?? []), ...extraCoverWarnings],
          validated_at: now,
        }),
        now,
        now,
      ],
    )
    if (cover) {
      await context.db.run(
        `INSERT INTO "content_media" ("id", "article_id", "storage_key", "media_type", "alt_text",
           "attribution", "license_status", "created_at")
         VALUES (?, ?, ?, 'image', ?, ?, ?, ?)`,
        [crypto.randomUUID(), articleId, mediaKeyOf(cover.url), cover.alt, coverAttribution, coverLicense, now],
      )
    }

    // Record the path the article is allowed to have taken rather than jumping
    // it: GENERATING -> DRAFT -> VALIDATING -> final, each hop asserted in the
    // module. One UPDATE writes the outcome the assertions justify.
    const status = autoApprove
      ? await context.db.run(
          `UPDATE "content_articles" SET "status" = ?, "approved_by" = ?, "approved_at" = ?, "updated_at" = ?
            WHERE "id" = ? AND "status" = 'GENERATING'`,
          [finalStatus, 'auto:brand-gate', now, now, articleId],
        )
      : await context.db.run(
          `UPDATE "content_articles" SET "status" = ?, "updated_at" = ? WHERE "id" = ? AND "status" = 'GENERATING'`,
          [finalStatus, now, articleId],
        )

    await context.db.run(
      `INSERT INTO "content_article_revisions" ("id", "article_id", "revision_number", "title", "body",
         "seo_metadata", "change_summary", "created_at")
       VALUES (?, ?, 1, ?, ?, ?, 'Initial generated draft', ?)`,
      [
        crypto.randomUUID(),
        articleId,
        parsed.draft.title,
        parsed.draft.body,
        toJsonText({ metaTitle: parsed.draft.meta_title, metaDescription: parsed.draft.meta_description }),
        now,
      ],
    )
    if (job.topic_id) {
      await context.db.run(`UPDATE "content_research_sources" SET "article_id" = ? WHERE "topic_id" = ?`, [articleId, String(job.topic_id)])
    }

    // The blog_posts row is created unpublished, mirroring the engine. The public
    // routes only serve Published rows since the draft-status leak was closed, so
    // this row is invisible to readers until a human publishes it.
    const blogPostId = crypto.randomUUID()
    await context.db.run(
      `INSERT INTO "blog_posts" ("id", "created_at", "updated_at", "title", "slug", "excerpt", "content",
         "author", "category", "tags", "featured_image_url", "status", "is_featured", "publish_date")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 0, NULL)`,
      [
        blogPostId,
        now,
        now,
        parsed.draft.title,
        slug,
        parsed.draft.excerpt,
        // Stored as HTML from the first write, the way every published row on the
        // site already is, so BlogManager opens a draft in the same shape it opens a
        // live post and the page never has to guess which one it got.
        markdownToHtml(parsed.draft.body, { title: parsed.draft.title }),
        DRAFT_AUTHOR_PLACEHOLDER,
        contentText(topic?.destination, 120) || 'Guide',
        toJsonText(jsonList(topic?.supporting_keywords)),
        cover?.url ?? null,
      ],
    )
    await context.db.run(`UPDATE "content_articles" SET "blog_post_id" = ? WHERE "id" = ?`, [blogPostId, articleId])

    // The gate's approved path writes the same artefacts a human approval
    // writes -- a review row and an enqueued publication -- so the audit trail
    // and the runner-facing queue are identical whichever actor approved.
    let publication: { jobId: string; status: string } | null = null
    if (autoApprove) {
      await context.db.run(
        `INSERT INTO "content_reviews" ("id", "article_id", "reviewer_id", "status", "comments", "quality_report", "reviewed_at")
         VALUES (?, ?, NULL, 'approved', ?, '{}', ?)`,
        [
          crypto.randomUUID(),
          articleId,
          'Auto-approved by the brand gate: validation passed with zero blocking warnings (auto_publish_enabled).',
          now,
        ],
      )
      const publicationId = crypto.randomUUID()
      await context.db.run(
        `INSERT INTO "content_publication_jobs" ("id", "article_id", "scheduled_at", "status", "attempts",
           "published_at", "last_error", "idempotency_key", "created_at", "updated_at")
         VALUES (?, ?, ?, 'queued', 0, NULL, NULL, ?, ?, ?)`,
        [publicationId, articleId, now, `publish-${articleId}-${now}`, now, now],
      )
      publication = { jobId: publicationId, status: 'queued' }
    }

    // attempt_count counts generations that actually ran, and a reported success is one
    // of them -- otherwise the panel shows 0 for a job that produced an article now
    // that the claim no longer counts. `status = 'running'` makes the write atomic
    // against a reap that beat the report here, the same guard the two failure reports
    // carry.
    await context.db.run(
      `UPDATE "content_generation_jobs" SET "status" = 'success', "attempt_count" = "attempt_count" + 1,
         "article_id" = ?, "completed_at" = ?,
         "model" = COALESCE(?, "model"), "provider" = COALESCE(?, "provider"), "token_usage" = ?,
         "estimated_cost" = ?, "last_error" = NULL, "updated_at" = ? WHERE "id" = ? AND "status" = 'running'`,
      [
        articleId,
        now,
        contentText(body.model, 120) || null,
        contentText(body.provider, 60) || null,
        Math.max(0, Math.floor(Number(body.token_usage ?? 0) || 0)),
        Math.max(0, Number(body.estimated_cost ?? 0) || 0),
        now,
        id,
      ],
    )
    if (job.topic_id) {
      await context.db.run(`UPDATE "content_topics" SET "status" = 'PLANNED', "updated_at" = ? WHERE "id" = ?`, [now, String(job.topic_id)])
    }

    return json({
      ok: true,
      articleId,
      slug,
      blogPostId,
      status: finalStatus,
      autoApproved: autoApprove,
      publication,
      status_write_applied: status,
      cover: cover?.url ?? null,
      cover_source: cover?.source ?? null,
      validation: { passed: validation.passed, checks: validation.checks, warnings: validation.warnings },
    }, 201, headers)
  } catch (error) {
    return contentError(context, error, headers, 'complete_failed')
  }
}

async function handleContentJobFail(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body

  const now = nowIso()
  try {
    const job = await context.db.first<Record<string, unknown>>(
      `SELECT "id", "status", "attempt_count" FROM "content_generation_jobs" WHERE "id" = ? LIMIT 1`,
      [id],
    )
    if (!job) return json({ error: 'job_not_found' }, 404, headers)

    const attempts = Number(job.attempt_count ?? 0)
    const status = attempts + 1 >= CONTENT_JOB_MAX_ATTEMPTS ? 'failed' : 'queued'
    const outcome = reportOutcomeJobQuery(
      id,
      now,
      contentText(body.error, CONTENT_LIMITS.errorText) || 'runner reported a failure',
      status,
    )
    await context.db.run(outcome.sql, outcome.params)
    return json({ ok: true, job_status: status, attempts: attempts + 1 }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'fail_report_failed')
  }
}

// --- publication queue -----------------------------------------------------
//
// On production the site reads Supabase blog_posts, the Worker holds no
// Supabase credential (D-020), and the publish transition enqueues a
// content_publication_jobs row instead of flipping the D1 mirror. The runner
// claims the job here, receives the fully computed blog_posts row, writes it to
// Supabase with the service key it alone holds, and reports back. Staging never
// creates a queued row -- its publishes flip in-request and record a 'success'
// audit row -- so these endpoints exist on staging but stay inert, which keeps
// the two environments on one bundle.

async function handleContentPublications(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const limit = boundedInt(context.url.searchParams.get('limit'), 50, 1, 200)
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT p.*, a."slug", a."title" FROM "content_publication_jobs" p
         LEFT JOIN "content_articles" a ON a."id" = p."article_id"
        ORDER BY p."created_at" DESC LIMIT ?`,
      [limit],
    )
    return json({ publications: rows.map((row) => publicationJobRow(row)) }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers)
  }
}

async function handleContentPublicationClaim(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied

  const now = nowIso()
  try {
    const olderThan = new Date(Date.now() - STALE_JOB_SECONDS * 1000).toISOString()

    // Same read-before-write discipline as the generation claim: the poll runs
    // every ~20 seconds against a normally empty queue, and the UPDATE costs a
    // D1 write even when it matches nothing. Ask first; write only to reap.
    const staleCheck = hasStalePublicationJobQuery(olderThan)
    if (await context.db.first<{ one: number }>(staleCheck.sql, staleCheck.params)) {
      const stale = reapStalePublicationJobsQuery(now, olderThan)
      await context.db.run(stale.sql, stale.params)
    }

    // The new accounting cannot leave a `queued` row at the attempts cap -- a
    // report counts the attempt and the failure path only re-queues below the
    // cap -- but the head-of-line guard mirrors the generation claim so a future
    // accounting change cannot silently starve the queue again.
    let retired = 0
    let candidate: { id: string } | null = null
    for (let pick = 0; pick < CONTENT_CLAIM_PICKS; pick += 1) {
      const headQuery = oldestQueuedPublicationJob()
      const head = await context.db.first<{ id: string; attempts: number | null }>(
        headQuery.sql,
        headQuery.params,
      )
      if (!head) break
      if (Number(head.attempts ?? 0) < PUBLICATION_MAX_ATTEMPTS) {
        candidate = { id: head.id }
        break
      }
      retired += await context.db.run(
        `UPDATE "content_publication_jobs"
            SET "status" = 'failed', "updated_at" = ?,
                "last_error" = COALESCE(NULLIF("last_error", ''), 'attempts exhausted without a report')
          WHERE "id" = ? AND "status" = 'queued' AND "attempts" >= ?`,
        [now, head.id, PUBLICATION_MAX_ATTEMPTS],
      )
    }

    if (!candidate) {
      const countQuery = publicationQueuedCountQuery(PUBLICATION_MAX_ATTEMPTS)
      const queued = await context.db.first<{ count: number }>(countQuery.sql, countQuery.params)
      const idle: Record<string, unknown> = { job: null, queued: Number(queued?.count ?? 0) }
      if (retired > 0) idle.retired_exhausted = retired
      return json(idle, 200, headers)
    }

    const claim = claimPublicationJobQuery(candidate.id, now, PUBLICATION_MAX_ATTEMPTS)
    const changes = await context.db.run(claim.sql, claim.params)
    if (changes !== 1) return json({ job: null, reason: 'claim_taken' }, 200, headers)

    const job = await context.db.first<Record<string, unknown>>(
      `SELECT p.*, a."slug", a."title" FROM "content_publication_jobs" p
         LEFT JOIN "content_articles" a ON a."id" = p."article_id" WHERE p."id" = ?`,
      [candidate.id],
    )
    const article = await context.db.first<Record<string, unknown>>(
      `SELECT "id", "title", "slug", "body", "blog_post_id", "topic_id", "category",
         "featured_image_url", "excerpt"
         FROM "content_articles" WHERE "id" = ? LIMIT 1`,
      [String(job?.article_id ?? '')],
    )
    if (!article) {
      // An article that vanished cannot be published by any retry, so this is a
      // terminal failure and it is recorded without spending an attempt, exactly
      // like the generation claim's 'topic is gone' path.
      await context.db.run(
        `UPDATE "content_publication_jobs" SET "status" = 'failed', "last_error" = 'article is gone',
           "updated_at" = ? WHERE "id" = ?`,
        [now, candidate.id],
      )
      return json({ job: null, reason: 'article_missing' }, 200, headers)
    }
    const blogPost = await context.db.first<Record<string, unknown>>(
      `SELECT * FROM "blog_posts" WHERE "id" = ? LIMIT 1`,
      [String(article.blog_post_id ?? '')],
    )
    if (!blogPost) {
      await context.db.run(
        `UPDATE "content_publication_jobs" SET "status" = 'failed', "last_error" = 'blog post is gone',
           "updated_at" = ? WHERE "id" = ?`,
        [now, candidate.id],
      )
      return json({ job: null, reason: 'blog_post_missing' }, 200, headers)
    }

    const presentation = await articlePresentation(context, article)
    // The full row the runner writes to Supabase. Every field is computed here so
    // the runner only transports bytes, and it matches the staging flip
    // branch-by-branch so the two environments cannot publish different content.
    const blogPostPayload = {
      id: String(blogPost.id),
      title: String(article.title ?? ''),
      slug: String(article.slug ?? ''),
      excerpt: contentText(blogPost.excerpt ?? article.excerpt, CONTENT_LIMITS.excerpt),
      content: presentation.html,
      author: bylineFor(blogPost.author),
      category: contentText(article.category ?? blogPost.category, 120) || 'Guide',
      tags: jsonList(blogPost.tags),
      // Only fill a missing cover, never replace one: the generated pick is
      // already on the row from the draft write, so anything different here was
      // set by a person in BlogManager.
      featured_image_url: blogPost.featured_image_url ?? presentation.cover?.url ?? null,
      status: 'Published',
      is_featured: Number(blogPost.is_featured ?? 0) === 1,
      publish_date: now.slice(0, 10),
      updated_at: now,
    }

    return json({ job: publicationJobRow(job), blog_post: blogPostPayload }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'publication_claim_failed')
  }
}

async function handleContentPublicationComplete(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied

  const now = nowIso()
  try {
    const job = await context.db.first<Record<string, unknown>>(
      `SELECT * FROM "content_publication_jobs" WHERE "id" = ? LIMIT 1`,
      [id],
    )
    if (!job) return json({ error: 'job_not_found' }, 404, headers)
    if (job.status !== 'running') return json({ error: 'job_is_not_running', status: job.status }, 409, headers)

    // The report applies first, guarded on 'running', so a reap that beat this
    // request cannot leave a success record on a row another runner is about to
    // re-claim -- the 409 is what tells the runner its report arrived late and
    // must not be retried. Only a report that actually applied gets the flip.
    const outcome = reportPublicationOutcomeQuery(id, now, null, 'success')
    const changes = await context.db.run(outcome.sql, outcome.params)
    if (changes !== 1) return json({ error: 'job_is_not_running' }, 409, headers)

    // Flip the D1 mirror only after the runner confirmed the Supabase write, so
    // the panel can never show Published ahead of the live site. The live row is
    // the source of truth for readers; these updates are the panel's mirror, and
    // a failure here costs only that mirror, not the publish.
    const article = await context.db.first<{ blog_post_id: string | null; slug: string | null }>(
      `SELECT "blog_post_id", "slug" FROM "content_articles" WHERE "id" = ? LIMIT 1`,
      [String(job.article_id ?? '')],
    )
    if (article?.blog_post_id) {
      await context.db.run(
        `UPDATE "blog_posts" SET "status" = 'Published', "publish_date" = ?, "updated_at" = ?
          WHERE "id" = ?`,
        [now.slice(0, 10), now, article.blog_post_id],
      )
    }
    // published_at mirrors what a staging publish writes at transition time;
    // COALESCE keeps a later re-publish from rewinding the first date.
    await context.db.run(
      `UPDATE "content_articles" SET "published_at" = COALESCE("published_at", ?), "updated_at" = ?
        WHERE "id" = ?`,
      [now, now, String(job.article_id ?? '')],
    )
    const revalidation = await revalidateBlog(String(article?.slug ?? ''), context.env)
    return json({ ok: true, job_status: 'success', revalidation }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'publication_complete_failed')
  }
}

async function handleContentPublicationFail(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body

  const now = nowIso()
  try {
    const job = await context.db.first<Record<string, unknown>>(
      `SELECT "id", "status", "attempts" FROM "content_publication_jobs" WHERE "id" = ? LIMIT 1`,
      [id],
    )
    if (!job) return json({ error: 'job_not_found' }, 404, headers)

    const attempts = Number(job.attempts ?? 0)
    const status = attempts + 1 >= PUBLICATION_MAX_ATTEMPTS ? 'failed' : 'queued'
    const outcome = reportPublicationOutcomeQuery(
      id,
      now,
      contentText(body.error, CONTENT_LIMITS.errorText) || 'runner reported a failure',
      status,
    )
    const changes = await context.db.run(outcome.sql, outcome.params)
    if (changes !== 1) return json({ error: 'job_is_not_running' }, 409, headers)
    return json({ ok: true, job_status: status, attempts: attempts + 1 }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'publication_fail_report_failed')
  }
}

async function handleContentPublicationRetry(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const now = nowIso()
  try {
    const job = await context.db.first<Record<string, unknown>>(
      `SELECT "id", "status", "attempts" FROM "content_publication_jobs" WHERE "id" = ? LIMIT 1`,
      [id],
    )
    if (!job) return json({ error: 'job_not_found' }, 404, headers)
    // Only a terminal failure is re-queued. A queued or running row needs no
    // retry, and a success row is the audit trail of a publish that happened --
    // the state machine's PUBLISHED -> ARCHIVED rule exists precisely because a
    // re-publish must go through this endpoint, not through a transition.
    if (job.status !== 'failed') return json({ error: 'job_is_not_failed', status: job.status }, 409, headers)
    await context.db.run(
      `UPDATE "content_publication_jobs" SET "status" = 'queued', "attempts" = 0,
         "last_error" = NULL, "claimed_at" = NULL, "updated_at" = ? WHERE "id" = ?`,
      [now, id],
    )
    return json({ ok: true, job_status: 'queued', attempts: 0 }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'publication_retry_failed')
  }
}

// --- settings ---

async function handleContentSettingsGet(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  try {
    return json({ settings: settingsRow(await contentSettings(context.db)) }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers)
  }
}

async function handleContentSettingsPut(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body
  if (body.approval_required === false || body.approval_required === 0 || body.approval_required === 'false') {
    return json({ error: 'ADR-004 requires approval to stay enabled' }, 409, headers)
  }

  try {
    const current = await contentSettings(context.db)
    if (!current) {
      await context.db.run(
        `INSERT INTO "content_automation_settings" ("id", "updated_at") VALUES ('default', ?)`,
        [nowIso()],
      )
    }
    const list = (value: unknown, fallback: unknown) => toJsonText(
      Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean).slice(0, 30)
        : jsonList(fallback),
    )

    const updates: Record<string, unknown> = { updated_at: nowIso(), updated_by: String(admin.id ?? '') }
    if (typeof body.weekly_target === 'number') updates.weekly_target = Math.min(50, Math.max(0, Math.floor(body.weekly_target)))
    if (typeof body.preferred_word_count === 'number') updates.preferred_word_count = Math.min(5000, Math.max(300, Math.floor(body.preferred_word_count)))
    if (typeof body.generation_enabled === 'boolean') updates.generation_enabled = body.generation_enabled ? 1 : 0
    if (typeof body.auto_publish_enabled === 'boolean') updates.auto_publish_enabled = body.auto_publish_enabled ? 1 : 0
    if (typeof body.cost_limit === 'number') updates.cost_limit = Math.max(0, body.cost_limit)
    if (typeof body.default_language === 'string') updates.default_language = body.default_language.slice(0, 20)
    if (typeof body.brand_voice === 'string') updates.brand_voice = body.brand_voice.slice(0, CONTENT_LIMITS.brandVoice)
    if (typeof body.image_license === 'string') updates.image_license = body.image_license.slice(0, 500)
    if (Array.isArray(body.preferred_categories)) updates.preferred_categories = list(body.preferred_categories, current?.preferred_categories)
    if (Array.isArray(body.approved_source_domains)) {
      const cleaned = (body.approved_source_domains as unknown[])
        .map((item) => normalizeDomain(String(item)))
        .filter(Boolean)
      // Stored canonical and unique, through the same normalisation isApprovedUrl
      // applies at read time: a pasted "https://www.Gov.bc.ca/terms" and the bare
      // domain typed by hand are one entry, not two rows in the panel list.
      updates.approved_source_domains = list([...new Set(cleaned)], current?.approved_source_domains)
    }
    if (Array.isArray(body.target_destinations)) updates.target_destinations = list(body.target_destinations, current?.target_destinations)

    const columns = Object.keys(updates)
    await context.db.run(
      `UPDATE "content_automation_settings" SET ${columns.map((column) => `"${column}" = ?`).join(', ')} WHERE "id" = 'default'`,
      [...columns.map((column) => updates[column])],
    )
    return json({ settings: settingsRow(await contentSettings(context.db)) }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'settings_update_failed')
  }
}

/**
 * The weekly topic-gen step posts its candidates here. Runner-gated like the
 * job routes: this is the machine's write path into the topic queue, and the
 * panel's POST /topics stays the human path. Dedupe is by trimmed lowercase
 * title across the whole queue, and every related property must be a real,
 * published, non-hidden property -- an invented backlink dies here, before
 * any draft is generated.
 */
async function handleContentTopicIngest(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied

  const body = await readContentBody(context, headers)
  if (body instanceof Response) return body
  const topics = Array.isArray(body.topics) ? body.topics.slice(0, 25) : []
  if (topics.length === 0) return json({ error: 'topics_required' }, 400, headers)

  const now = nowIso()
  try {
    // The panel's master switch also governs the autopilot: with generation
    // disabled the topics still land as ideas (the operator can batch-generate
    // them later), but the runner's weekly batch does not start jobs by itself.
    const settings = settingsRow(await contentSettings(context.db))
    const generationEnabled = settings?.generation_enabled === true
    const existingRows = await context.db.all<{ title: string }>(`SELECT "title" FROM "content_topics"`)
    const existingKeys = new Set(
      existingRows.map((row) => String(row.title ?? '').trim().toLowerCase()).filter(Boolean),
    )
    const propertyQuery = contentPropertyRowsQuery()
    const propertyRows = await context.db.all<Record<string, unknown>>(propertyQuery.sql, propertyQuery.params)
    const knownPropertyIds = new Set(propertyRows.map((row) => String(row.id)).filter(Boolean))
    const ingested: string[] = []
    const skipped: { title: string; reason: string }[] = []
    let enqueued = 0
    for (const candidate of topics) {
      const topic = (candidate && typeof candidate === 'object' ? candidate : {}) as Record<string, unknown>
      const parsed = topicIngestValues({ topic, existingKeys, knownPropertyIds })
      if (!parsed.ok) {
        skipped.push({ title: String(topic?.title ?? '(untitled)').slice(0, CONTENT_LIMITS.title), reason: parsed.error })
        continue
      }
      const topicId = crypto.randomUUID()
      await context.db.run(
        `INSERT INTO "content_topics" ("id", "title", "description", "target_keyword", "supporting_keywords",
           "search_intent", "destination", "related_property_ids", "status", "created_at", "updated_at")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'IDEA', ?, ?)`,
        [
          topicId,
          parsed.values.title,
          parsed.values.description,
          parsed.values.target_keyword,
          toJsonText(parsed.values.supporting_keywords),
          parsed.values.search_intent,
          parsed.values.destination,
          toJsonText(parsed.values.related_property_ids),
          now,
          now,
        ],
      )
      existingKeys.add(parsed.key)
      ingested.push(topicId)
      if (generationEnabled) {
        // The same primitive the panel's generate routes use: the idempotency
        // key makes a re-ingest of the same title reuse the pending job, and
        // the topic flips IDEA -> PLANNED inside, so a claimed job can never
        // be enqueued twice.
        const queued = await queueGenerationJob(context.db, { id: topicId, status: 'IDEA' }, now)
        enqueued += queued.jobId ? 1 : 0
      }
    }
    return json({ ingested: ingested.length, topicIds: ingested, skipped, enqueued }, 201, headers)
  } catch (error) {
    return contentError(context, error, headers, 'topic_ingest_failed')
  }
}

/**
 * The weekly topic-gen step's facts about the homes: enough for the model to
 * write topics grounded in real properties (the slugs become the backlink
 * targets) without handing the runner owner-only columns. Runner-gated,
 * read-only.
 */
async function handleContentPropertiesBrief(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const denied = await requireContentRunner(context, headers)
  if (denied) return denied
  try {
    const query = contentPropertyRowsQuery()
    const rows = await context.db.all<Record<string, unknown>>(query.sql, query.params)
    return json({
      properties: rows.map((row) => ({
        id: String(row.id ?? ''),
        slug: String(row.slug ?? ''),
        title: String(row.title ?? ''),
        city: String(row.city ?? ''),
        location: jsonObject(row.location),
        bedrooms: Number(row.bedrooms ?? 0),
        max_guests: Number(row.max_guests ?? 0),
        featured_image_url: String(row.featured_image_url ?? ''),
        is_featured: booleanFlag(row.is_featured),
      })),
    }, 200, headers)
  } catch (error) {
    return contentError(context, error, headers, 'properties_brief_failed')
  }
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
  // Changed rows arrive verbatim, so a `property_images` update would otherwise hand the
  // SPA a legacy URL through the realtime path even after the list routes were moved
  // behind `jsonMedia` (step 3). Three `includes()` scans over the payload is the cost.
  return jsonMedia(context, { now: nowIso(), since, tables, changes, counts, errors }, 200, headers)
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
      // RN-S5: never persist a browser/source-declared type verbatim here either. mediaResponseMeta
      // pins the stored metadata to an inline-safe allowlist or to application/octet-stream, which the
      // read path then treats as unknown and downloads.
      const served = mediaResponseMeta({
        declaredType: item.metadata?.mimetype || objectResponse.headers.get('content-type'),
        key,
      })
      await mediaStore.put(key, buffer, { httpMetadata: { contentType: served.contentType } })
      const publicBase = context.env.MEDIA_PUBLIC_BASE_URL?.replace(/\/$/, '')
      const publicUrl = publicBase ? `${publicBase}/${key}` : `r2://${key}`
      await context.db.run(
        `INSERT INTO media_objects (id, source_bucket, source_key, r2_key, public_url, content_type, size_bytes, sha256, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), bucket, sourceKey, key, publicUrl, served.contentType, buffer.byteLength, await sha256Buffer(buffer), admin.id],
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
// Owner CRM (sales journey)
// ============================================
//
// Authentication for these routes is `requireCrmUser`: any valid session is
// accepted, then the actor is derived — an admin sees everything, an agent
// (a crm_agents row with no admin role) is scoped to their cities plus any
// client assigned to them. The rules themselves live in crm.mjs / crm-steps.mjs;
// the handlers below only authenticate, read parameters and run SQL.

interface CrmGate {
  user: Record<string, unknown>
  actor: Actor
}

async function requireCrmUser(context: RouteContext): Promise<CrmGate | Response> {
  const headers = corsHeaders(context.request, context.env)
  const user = await getSessionUser(context.db, context.request)
  if (!user) return json({ error: 'unauthenticated' }, 401, headers)
  const admin = await isAdmin(context.db, user.id)
  const agentStmt = crmAgentQuery(String(user.id))
  const agent = await context.db.first<{ id: string; is_active: number }>(agentStmt.sql, agentStmt.params)
  if (admin) {
    // An admin who also has an agent row keeps the agentId (for claim logic) but
    // the scope clause already returns '' for admins, so cities stay empty.
    return { user, actor: { isAdmin: true, agentId: agent ? String(agent.id) : null, cities: [] } }
  }
  if (!agent || !agent.is_active) {
    // A session with neither an admin role nor an active crm_agents row has no
    // CRM access — this is the section-level denial the SPA renders.
    return json({ error: 'no_crm_access' }, 403, headers)
  }
  const citiesStmt = agentCitiesQuery(String(agent.id))
  const cityRows = await context.db.all<{ city: string }>(citiesStmt.sql, citiesStmt.params)
  return { user, actor: { isAdmin: false, agentId: String(agent.id), cities: cityRows.map((row) => row.city) } }
}

/** Mirrors clientScopeClause's per-row decision: may this actor touch this client? */
function crmMayTouch(actor: Actor, row: Record<string, unknown>): boolean {
  if (actor.isAdmin) return true
  const agentId = row.agent_id
  if (typeof agentId === 'string' && agentId && agentId === actor.agentId) return true
  return actor.cities.includes(String(row.city))
}

async function handleCrmSteps(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  return json({ pipeline: PIPELINE }, 200, headers)
}

async function handleCrmClients(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const params = context.url.searchParams
  const scope = clientScopeClause(gate.actor)
  const order = { due: 'due_asc', created: 'created_desc', name: 'name_asc', updated: 'updated_desc' }[params.get('order') ?? ''] ?? 'updated_desc'
  const limit = boundedInt(params.get('limit'), 50, 1, 200)
  const offset = boundedInt(params.get('offset'), 0, 0, 1_000_000)
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const weekEnd = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10)
  const filters = {
    status: params.get('status') ?? undefined,
    stage: params.get('stage') ?? undefined,
    city: params.get('city') ?? undefined,
    agentId: params.get('agent_id') ?? undefined,
    routing: params.get('routing') ?? undefined,
    q: params.get('q') ?? undefined,
    due: params.get('due') ?? undefined,
  }
  const query = listClientsQuery({ filters, scope, order, limit, offset, today, weekEnd })
  try {
    const rows = await context.db.all<Record<string, unknown>>(query.sql, query.params)
    const totalRow = await context.db.first<{ count: number }>(query.countSql, query.countParams)
    return json({
      table: 'crm_clients',
      rows: rows.map((row) => clientRowToApi(row)),
      total: totalRow?.count ?? 0,
      limit,
      offset,
    }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
}

async function fetchCrmClient(context: RouteContext, id: string): Promise<Record<string, unknown> | null> {
  return context.db.first<Record<string, unknown>>(
    `SELECT c.*, a.display_name AS agent_name FROM crm_clients c
     LEFT JOIN crm_agents a ON a.id = c.agent_id WHERE c.id = ? LIMIT 1`,
    [id],
  )
}

async function handleCrmClient(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const row = await fetchCrmClient(context, id)
  if (!row) return json({ error: 'not_found' }, 404, headers)
  if (!crmMayTouch(gate.actor, row)) return json({ error: 'forbidden' }, 403, headers)
  return json({ client: clientRowToApi(row) }, 200, headers)
}

async function handleCrmClientActivities(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const client = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_clients WHERE id = ? LIMIT 1', [id])
  if (!client) return json({ error: 'not_found' }, 404, headers)
  if (!crmMayTouch(gate.actor, client)) return json({ error: 'forbidden' }, 403, headers)
  try {
    const rows = await context.db.all<Record<string, unknown>>(
      `SELECT * FROM activities WHERE entity_type = 'crm_client' AND entity_id = ? ORDER BY created_at DESC LIMIT 100`,
      [id],
    )
    return json({ activities: rows }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
}

async function handleCreateCrmClient(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const coerced = coerceClientFields(body)
  if (!coerced.ok) return json({ error: coerced.error ?? 'invalid_field', field: coerced.field }, 400, headers)
  const values = coerced.updates ?? {}
  if (!values.first_name) return json({ error: 'first_name_required' }, 400, headers)
  if (!values.city) return json({ error: 'city_required' }, 400, headers)

  let agentId: string | null = null
  let routingStatus = 'needs_assignment'
  if (!gate.actor.isAdmin) {
    // An agent may only add a client in a city they cover, and it self-assigns.
    if (!gate.actor.cities.includes(String(values.city))) {
      return json({ error: 'city_not_allowed' }, 403, headers)
    }
    agentId = gate.actor.agentId
    routingStatus = 'city_assigned'
  } else {
    const requestedAgent = typeof body.agent_id === 'string' ? body.agent_id.trim() : ''
    if (requestedAgent) {
      const agent = await context.db.first<{ id: string }>('SELECT id FROM crm_agents WHERE id = ? AND is_active = 1 LIMIT 1', [requestedAgent])
      if (agent) { agentId = String(agent.id); routingStatus = 'city_assigned' }
    }
    if (!agentId) {
      const firstCall = firstCallAgentQuery(String(values.city))
      const route = routeForCity(await context.db.first<{ id: string }>(firstCall.sql, firstCall.params))
      agentId = route.agentId
      routingStatus = route.routingStatus
    }
  }

  const id = crypto.randomUUID()
  const now = nowIso()
  const insert = clientInsertStatement({ id, values, now, routingStatus, agentId, createdBy: String(gate.user.id), source: 'manual' })
  if (!insert.ok) return json({ error: insert.error ?? 'invalid' }, 400, headers)
  try {
    await context.db.run(insert.sql!, insert.params!)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  const activity = activityInsert({
    id: crypto.randomUUID(), entityId: id, activityType: 'crm_client_created',
    subject: `Client created — ${values.first_name}`, createdBy: String(gate.user.id), now,
  })
  if (activity.ok) await context.db.run(activity.sql!, activity.params!)
  return json({ client: clientRowToApi(await fetchCrmClient(context, id)) }, 201, headers)
}

async function handleUpdateCrmClient(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const existing = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_clients WHERE id = ? LIMIT 1', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  if (!crmMayTouch(gate.actor, existing)) return json({ error: 'forbidden' }, 403, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const expectedRevision = Number(body.revision)
  if (!Number.isFinite(expectedRevision)) return json({ error: 'revision_required' }, 400, headers)

  // An agent may not move a client to a city they do not cover.
  if (!gate.actor.isAdmin && typeof body.city === 'string') {
    const nextCity = String(body.city).trim()
    if (nextCity && !gate.actor.cities.includes(nextCity)) {
      return json({ error: 'city_not_allowed' }, 403, headers)
    }
  }

  const patch = clientPatchStatement(body, id, expectedRevision, nowIso())
  if (!patch.ok) return json({ error: patch.error ?? 'invalid_field', field: patch.field }, 400, headers)
  try {
    const changes = await context.db.run(patch.sql!, patch.params!)
    if (changes === 0) {
      const fresh = await context.db.first<Record<string, unknown>>('SELECT id FROM crm_clients WHERE id = ? LIMIT 1', [id])
      if (!fresh) return json({ error: 'not_found' }, 404, headers)
      return json({ error: 'revision_conflict' }, 409, headers)
    }
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }

  const now = nowIso()
  // Reassignment is admin-only and outside the generic patch whitelist, so it is
  // a separate explicit write (with an audit activity).
  if (gate.actor.isAdmin && typeof body.agent_id === 'string') {
    const targetAgent = body.agent_id.trim()
    if (targetAgent) {
      const agent = await context.db.first<{ id: string; display_name: string }>('SELECT id, display_name FROM crm_agents WHERE id = ? AND is_active = 1 LIMIT 1', [targetAgent])
      if (agent) {
        await context.db.run(`UPDATE crm_clients SET agent_id = ?, routing_status = 'city_assigned', updated_at = ? WHERE id = ?`, [String(agent.id), now, id])
        const activity = activityInsert({
          id: crypto.randomUUID(), entityId: id, activityType: 'crm_assigned',
          subject: `Assigned to ${agent.display_name}`, createdBy: String(gate.user.id), now,
        })
        if (activity.ok) await context.db.run(activity.sql!, activity.params!)
      }
    } else {
      await context.db.run(`UPDATE crm_clients SET agent_id = NULL, routing_status = 'needs_assignment', updated_at = ? WHERE id = ?`, [now, id])
    }
  }

  // A city change on an unassigned client re-routes it through the first-call agent.
  if (typeof body.city === 'string' && existing.routing_status === 'needs_assignment') {
    const firstCall = firstCallAgentQuery(String(body.city).trim())
    const route = routeForCity(await context.db.first<{ id: string }>(firstCall.sql, firstCall.params))
    if (route.agentId) {
      await context.db.run(
        `UPDATE crm_clients SET agent_id = ?, routing_status = 'city_assigned', updated_at = ? WHERE id = ? AND routing_status = 'needs_assignment'`,
        [route.agentId, now, id],
      )
    }
  }

  return json({ client: clientRowToApi(await fetchCrmClient(context, id)) }, 200, headers)
}

async function handleCrmWorkflow(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const existing = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_clients WHERE id = ? LIMIT 1', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  if (!crmMayTouch(gate.actor, existing)) return json({ error: 'forbidden' }, 403, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const expectedRevision = Number(body.revision)
  if (!Number.isFinite(expectedRevision)) return json({ error: 'revision_required' }, 400, headers)
  const sanitized = sanitizeWorkflow(body.workflow)
  try {
    const changes = await context.db.run(
      'UPDATE crm_clients SET workflow_json = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?',
      [JSON.stringify(sanitized), nowIso(), id, expectedRevision],
    )
    if (changes === 0) {
      const fresh = await context.db.first<Record<string, unknown>>('SELECT id FROM crm_clients WHERE id = ? LIMIT 1', [id])
      if (!fresh) return json({ error: 'not_found' }, 404, headers)
      return json({ error: 'revision_conflict' }, 409, headers)
    }
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  return json({ client: clientRowToApi(await fetchCrmClient(context, id)) }, 200, headers)
}

async function handleCrmStage(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const existing = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_clients WHERE id = ? LIMIT 1', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const targetStage = typeof body.stage === 'string' ? body.stage.trim() : ''
  if (!targetStage) return json({ error: 'stage_required' }, 400, headers)
  if (existing.status === 'closed') return json({ error: 'client_closed' }, 422, headers)

  const plan = planStageChange({ client: existing as unknown as ClientRow, targetStage, actor: gate.actor })
  if (!plan.ok) {
    if (plan.error === 'forbidden') return json({ error: 'forbidden' }, 403, headers)
    if (plan.error === 'unknown_stage') return json({ error: 'unknown_stage' }, 400, headers)
    if (plan.error === 'stage_not_complete') return json({ error: 'stage_not_complete', missing: plan.missing }, 422, headers)
    return json({ error: plan.error }, 400, headers)
  }
  if (plan.noop) return json({ client: clientRowToApi(existing) }, 200, headers)

  const now = nowIso()
  const from = String(existing.stage)
  const to = plan.stage
  // Forward moves stamp the current stage's completion time; a claim sets the agent.
  let workflowText = String(existing.workflow_json)
  if (plan.direction === 'forward') {
    workflowText = JSON.stringify(markStageCompleted(existing.workflow_json, from, now))
  }
  const sets = ['stage = ?', 'workflow_json = ?', 'updated_at = ?']
  const params: unknown[] = [to, workflowText, now]
  if (plan.claim && gate.actor.agentId) {
    sets.push('agent_id = ?', "routing_status = 'city_assigned'")
    params.push(gate.actor.agentId)
  }
  params.push(id)
  try {
    await context.db.run(`UPDATE crm_clients SET ${sets.join(', ')} WHERE id = ?`, params)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  const activity = activityInsert({
    id: crypto.randomUUID(), entityId: id, activityType: 'crm_stage_changed',
    subject: `Stage ${from} → ${to}`, createdBy: String(gate.user.id), now,
  })
  if (activity.ok) await context.db.run(activity.sql!, activity.params!)
  return json({ client: clientRowToApi(await fetchCrmClient(context, id)) }, 200, headers)
}

async function handleCrmNotes(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const existing = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_clients WHERE id = ? LIMIT 1', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  if (!crmMayTouch(gate.actor, existing)) return json({ error: 'forbidden' }, 403, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const type = typeof body.type === 'string' && body.type ? body.type : 'note'
  if (!NOTE_TYPES.includes(type)) return json({ error: 'invalid_type' }, 400, headers)
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 200) : ''
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, CRM_LIMITS.freeText) : ''
  if (!subject && !notes) return json({ error: 'missing_content' }, 400, headers)
  const now = nowIso()
  const followUpRequired = Boolean(body.follow_up_required)
  const followUpDate = typeof body.follow_up_date === 'string' ? body.follow_up_date.trim() : null
  const activity = activityInsert({
    id: crypto.randomUUID(), entityId: id, activityType: type,
    subject: subject || null, notes: notes || null,
    direction: typeof body.direction === 'string' ? body.direction : null,
    durationMinutes: typeof body.duration_minutes === 'number' || typeof body.duration_minutes === 'string' ? body.duration_minutes : null,
    createdBy: String(gate.user.id), followUpRequired, followUpDate, now,
  })
  if (!activity.ok) return json({ error: activity.error ?? 'invalid' }, 400, headers)
  try {
    await context.db.run(activity.sql!, activity.params!)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  // A follow-up date on the note also drives the client's next_action_due.
  if (followUpRequired && followUpDate && /^\d{4}-\d{2}-\d{2}$/.test(followUpDate)) {
    await context.db.run('UPDATE crm_clients SET next_action_due = ?, updated_at = ? WHERE id = ?', [followUpDate, now, id])
  }
  return json({ ok: true }, 201, headers)
}

async function handleCrmStatus(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const existing = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_clients WHERE id = ? LIMIT 1', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  if (!crmMayTouch(gate.actor, existing)) return json({ error: 'forbidden' }, 403, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const targetStatus = typeof body.status === 'string' ? body.status.trim() : ''
  const closedReason = typeof body.closed_reason === 'string' ? body.closed_reason : null
  const now = nowIso()

  // Owners dedupe lookup before planning, so a 'won' move can link or create.
  let existingOwner: { id: string } | null = null
  const email = typeof existing.email === 'string' ? existing.email.trim() : ''
  if (email) {
    const lookup = ownerByEmailQuery(email)
    existingOwner = await context.db.first<{ id: string }>(lookup.sql, lookup.params)
  }
  const plan = planStatusChange({ client: existing as unknown as ClientRow, targetStatus, closedReason, existingOwner, nowIso: now })
  if (!plan.ok) {
    if (plan.error === 'closed_reason_required') return json({ error: 'closed_reason_required' }, 422, headers)
    if (plan.error === 'unknown_status') return json({ error: 'unknown_status' }, 400, headers)
    return json({ error: plan.error }, 400, headers)
  }

  const from = String(existing.status)
  let ownerId = existing.owner_id ? String(existing.owner_id) : null
  const activities: ActivityResult[] = []

  if (plan.status === 'won') {
    const link = plan.ownersLink
    if (link?.action === 'create' && link.owner) {
      const ownerRow = { ...link.owner, id: crypto.randomUUID() }
      const insert = ownersInsertStatement(ownerRow)
      try {
        await context.db.run(insert.sql, insert.params)
      } catch (error) {
        return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
      }
      // Re-select: ON CONFLICT DO NOTHING may have raced an existing row. The
      // planned owner's email is the client's own (planOwnersLink trims it), so
      // the lookup above's `email` is the same key.
      const lookup = ownerByEmailQuery(email)
      const found = await context.db.first<{ id: string }>(lookup.sql, lookup.params)
      if (!found) return json({ error: 'owners_link_failed' }, 500, headers)
      ownerId = String(found.id)
    } else if (link?.action === 'link' && link.owner_id) {
      ownerId = String(link.owner_id)
    } else if (link?.action === 'skip') {
      activities.push(activityInsert({
        id: crypto.randomUUID(), entityId: id, activityType: 'note',
        subject: 'Signed without an email — no owners row created', createdBy: String(gate.user.id), now,
      }))
    }
  }

  const sets = ['status = ?', 'updated_at = ?', 'revision = revision + 1']
  const params: unknown[] = [plan.status, now]
  if (plan.status === 'won') {
    sets.push('owner_id = ?', 'signed_at = COALESCE(signed_at, ?)', 'closed_reason = NULL')
    params.push(ownerId, now)
  } else if (plan.status === 'closed') {
    sets.push('closed_reason = ?')
    params.push(plan.closedReason)
  } else {
    sets.push('closed_reason = NULL')
  }
  params.push(id)
  try {
    await context.db.run(`UPDATE crm_clients SET ${sets.join(', ')} WHERE id = ?`, params)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }

  activities.push(activityInsert({
    id: crypto.randomUUID(), entityId: id, activityType: 'crm_status_changed',
    subject: `Status ${from} → ${plan.status}`, createdBy: String(gate.user.id), now,
  }))
  if (plan.status === 'won') {
    activities.push(activityInsert({
      id: crypto.randomUUID(), entityId: id, activityType: 'crm_signed',
      subject: ownerId ? 'Signed — owners row linked' : 'Signed', createdBy: String(gate.user.id), now,
    }))
  }
  for (const activity of activities) {
    if (activity.ok) await context.db.run(activity.sql!, activity.params!)
  }

  return json({ client: clientRowToApi(await fetchCrmClient(context, id)) }, 200, headers)
}

async function handleAdminCrmAgents(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const query = agentListQuery()
  try {
    const rows = await context.db.all<Record<string, unknown>>(query.sql, query.params)
    const agents = rows.map((row) => {
      let cities: unknown = []
      try {
        cities = row.cities ? JSON.parse(String(row.cities)) : []
      } catch {
        cities = []
      }
      return { ...row, cities }
    })
    return json({ agents }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
}

async function handleAdminCreateCrmAgent(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const validated = validateAgentBody(body)
  if (!validated.ok) return json({ error: validated.error ?? 'invalid' }, 400, headers)
  const values = validated.values!
  const existingUser = await context.db.first<{ id: string }>('SELECT id FROM users WHERE lower(email) = ? LIMIT 1', [values.email])
  if (existingUser) return json({ error: 'email_taken' }, 409, headers)
  // At most one first-call agent per city (the partial unique index enforces it too).
  for (const entry of values.cities) {
    if (!entry.is_first_call) continue
    const clash = await context.db.first<{ city: string }>('SELECT city FROM crm_agent_cities WHERE city = ? AND is_first_call = 1 LIMIT 1', [entry.city])
    if (clash) return json({ error: 'first_call_taken', city: entry.city }, 409, headers)
  }

  const userId = crypto.randomUUID()
  const agentId = crypto.randomUUID()
  const now = nowIso()
  try {
    await context.db.run(
      `INSERT INTO users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at, is_sso_user, is_anonymous, email_change_confirm_status)
       VALUES (?, 'authenticated', 'authenticated', ?, ?, '{"provider":"email","providers":["email"]}', '{}', 0, ?, ?, 0, 0, 0)`,
      [userId, values.email, now, now, now],
    )
    // No admin_user_roles row: an agent is a plain user, not an admin.
    if (values.password) await upsertCredential(context.db, userId, values.password)
    await context.db.run(
      'INSERT INTO crm_agents (id, user_id, display_name, email, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [agentId, userId, values.display_name, values.email, values.is_active ? 1 : 0, now, now],
    )
    for (const entry of values.cities) {
      await context.db.run('INSERT INTO crm_agent_cities (agent_id, city, is_first_call) VALUES (?, ?, ?)', [agentId, entry.city, entry.is_first_call ? 1 : 0])
    }
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  return json({
    agent: { id: agentId, user_id: userId, email: values.email, display_name: values.display_name, cities: values.cities, is_active: values.is_active },
  }, 201, headers)
}

async function handleAdminUpdateCrmAgent(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const agent = await context.db.first<{ id: string; user_id: string }>('SELECT id, user_id FROM crm_agents WHERE id = ? LIMIT 1', [id])
  if (!agent) return json({ error: 'not_found' }, 404, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const now = nowIso()
  if (typeof body.display_name === 'string' && body.display_name.trim()) {
    await context.db.run('UPDATE crm_agents SET display_name = ?, updated_at = ? WHERE id = ?', [body.display_name.trim().slice(0, CRM_LIMITS.displayName), now, id])
  }
  if (body.is_active !== undefined) {
    const active = Boolean(body.is_active)
    await context.db.run('UPDATE crm_agents SET is_active = ?, updated_at = ? WHERE id = ?', [active ? 1 : 0, now, id])
    if (!active) await revokeUserSessions(context.db, String(agent.user_id))
  }
  if (Array.isArray(body.cities)) {
    // validateAgentBody with placeholder identity fields reuses the city rules; only
    // city errors can survive, since the placeholders are always valid.
    const parsed = validateAgentBody({ email: 'placeholder@restnest.ca', display_name: 'placeholder', cities: body.cities })
    if (!parsed.ok) return json({ error: parsed.error ?? 'invalid_cities' }, 400, headers)
    for (const entry of parsed.values!.cities) {
      if (!entry.is_first_call) continue
      const clash = await context.db.first<{ city: string }>('SELECT city FROM crm_agent_cities WHERE city = ? AND is_first_call = 1 AND agent_id <> ? LIMIT 1', [entry.city, id])
      if (clash) return json({ error: 'first_call_taken', city: entry.city }, 409, headers)
    }
    await context.db.batch([
      { sql: 'DELETE FROM crm_agent_cities WHERE agent_id = ?', params: [id] },
      ...parsed.values!.cities.map((entry) => ({
        sql: 'INSERT INTO crm_agent_cities (agent_id, city, is_first_call) VALUES (?, ?, ?)',
        params: [id, entry.city, entry.is_first_call ? 1 : 0],
      })),
    ])
  }
  const row = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_agents WHERE id = ? LIMIT 1', [id])
  return json({ agent: row }, 200, headers)
}

async function handleAdminDeleteCrmAgent(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const agent = await context.db.first<{ id: string; user_id: string }>('SELECT id, user_id FROM crm_agents WHERE id = ? LIMIT 1', [id])
  if (!agent) return json({ error: 'not_found' }, 404, headers)
  try {
    // Unassign their clients first so routing reflects reality, then drop the agent
    // and their user. Cities go explicitly too (FK enforcement differs D1 vs prod).
    await context.db.run(`UPDATE crm_clients SET agent_id = NULL, routing_status = 'needs_assignment', updated_at = ? WHERE agent_id = ?`, [nowIso(), id])
    await context.db.run('DELETE FROM crm_agent_cities WHERE agent_id = ?', [id])
    await context.db.run('DELETE FROM crm_agents WHERE id = ?', [id])
    if (agent.user_id) {
      await revokeUserSessions(context.db, String(agent.user_id))
      await context.db.run('DELETE FROM user_credentials WHERE user_id = ?', [String(agent.user_id)])
      await context.db.run('DELETE FROM users WHERE id = ?', [String(agent.user_id)])
    }
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  return json({ ok: true }, 200, headers)
}

async function handleAdminCrmRouting(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  try {
    const firstCalls = await context.db.all<{ city: string; agent_id: string | null; display_name: string | null; email: string | null }>(
      `SELECT ac.city, ac.agent_id, a.display_name, a.email
       FROM crm_agent_cities ac LEFT JOIN crm_agents a ON a.id = ac.agent_id
       WHERE ac.is_first_call = 1`,
    )
    const byCity: Record<string, Record<string, unknown>> = {}
    for (const city of CITY_OPTIONS) {
      byCity[city] = { first_call_agent_id: null, first_call_agent_name: null, first_call_agent_email: null, needs_assignment: 0 }
    }
    for (const row of firstCalls) {
      if (byCity[row.city]) {
        byCity[row.city] = {
          first_call_agent_id: row.agent_id,
          first_call_agent_name: row.display_name,
          first_call_agent_email: row.email,
          needs_assignment: 0,
        }
      }
    }
    const queue = await context.db.all<{ city: string; count: number }>(
      `SELECT city, COUNT(*) AS count FROM crm_clients WHERE routing_status = 'needs_assignment' GROUP BY city`,
    )
    for (const row of queue) {
      if (byCity[row.city]) byCity[row.city].needs_assignment = Number(row.count)
    }
    const unassigned = await context.db.all<Record<string, unknown>>(
      `SELECT c.id, c.first_name, c.last_name, c.city, c.created_at FROM crm_clients c
       WHERE c.routing_status = 'needs_assignment' ORDER BY c.created_at ASC LIMIT 100`,
    )
    return json({ cities: byCity, needs_assignment: unassigned }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
}

async function handleAdminSetCrmRouting(context: RouteContext, city: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  if (!CITY_OPTIONS.includes(city)) return json({ error: 'invalid_city' }, 400, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const agentId = typeof body.agent_id === 'string' ? body.agent_id.trim() : ''
  if (!agentId) {
    await context.db.batch(setFirstCallStatements(city, null, nowIso()))
    return json({ ok: true, city, agent_id: null }, 200, headers)
  }
  const agent = await context.db.first<{ id: string }>('SELECT id FROM crm_agents WHERE id = ? AND is_active = 1 LIMIT 1', [agentId])
  if (!agent) return json({ error: 'agent_not_found' }, 404, headers)
  const covers = await context.db.first<{ agent_id: string }>('SELECT agent_id FROM crm_agent_cities WHERE agent_id = ? AND city = ? LIMIT 1', [agentId, city])
  if (!covers) return json({ error: 'agent_city_mismatch' }, 400, headers)
  await context.db.batch(setFirstCallStatements(city, agentId, nowIso()))
  return json({ ok: true, city, agent_id: agentId }, 200, headers)
}

// --- Owner CRM: Sales overview + the photographer directory ---------------------------
// The arithmetic lives in crm.mjs (buildCrmOverview, agentRollups) so every definition is
// auditable under node --test. These handlers authenticate, read parameters and run SQL
// and nothing else, which is the rule the rest of the CRM routes already follow.

/** crm_photographers rows: JSON city column and 0/1 flag shaped the way the SPA reads. */
function photographerRowToApi(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null
  return { ...row, cities: parseCityList(row.cities), is_active: Boolean(Number(row.is_active)) }
}

async function handleCrmOverview(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  // Admin-only on purpose. The per-agent cards name every agent working a city, which
  // is a team view rather than a personal one; the SPA hides the tab from agents, and a
  // direct call gets 403 instead of a quietly narrowed dataset nobody asked for.
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const city = context.url.searchParams.get('city') ?? ''
  if (city && !CITY_OPTIONS.includes(city)) return json({ error: 'invalid_city' }, 400, headers)
  const limit = boundedInt(context.url.searchParams.get('limit'), OVERVIEW_LIMITS.clients, 1, OVERVIEW_LIMITS.clients)
  const activityLimit = boundedInt(context.url.searchParams.get('activity_limit'), OVERVIEW_LIMITS.activities, 1, 200)
  const today = new Date().toISOString().slice(0, 10)
  const scope = clientScopeClause({ isAdmin: true, agentId: null, cities: [] })
  try {
    const clientQuery = overviewClientsQuery({ scope, limit })
    const activityQuery = overviewActivitiesQuery({ scope, limit: activityLimit })
    const agentQuery = agentListQuery()
    const clients = await context.db.all<Record<string, unknown>>(clientQuery.sql, clientQuery.params)
    const activities = await context.db.all<Record<string, unknown>>(activityQuery.sql, activityQuery.params)
    const agents = await context.db.all<Record<string, unknown>>(agentQuery.sql, agentQuery.params)
    // A city filter narrows every number on the page, the per-city block included, so
    // the payload always describes one population instead of two.
    const inCity = (rows: Record<string, unknown>[]) => (city ? rows.filter((row) => row.city === city) : rows)
    const overview = buildCrmOverview({ clients: inCity(clients), agents, activities: inCity(activities), today })
    return json({ ...overview, city: city || null }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
}

/** The agent-facing read: who can shoot in this client's city. Active rows only. */
async function handleCrmPhotographers(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const gate = await requireCrmUser(context)
  if (gate instanceof Response) return gate
  const city = context.url.searchParams.get('city') ?? ''
  if (city && !CITY_OPTIONS.includes(city)) return json({ error: 'invalid_city' }, 400, headers)
  const query = photographerListQuery({ activeOnly: true })
  try {
    const rows = await context.db.all<Record<string, unknown>>(query.sql, query.params)
    const photographers = rows.map((row) => photographerRowToApi(row)).filter(Boolean) as Record<string, unknown>[]
    // Filtering after the read, not in SQL: `cities` is a JSON column and the directory
    // is a dozen rows, so a JSON1 predicate would buy nothing and cost a dialect
    // assumption. photographersForCity is the same rule the step UI applies.
    return json({ photographers: city ? photographersForCity(photographers, city) : photographers }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
}

async function handleAdminCrmPhotographers(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const query = photographerListQuery({ activeOnly: context.url.searchParams.get('active_only') === '1' })
  try {
    const rows = await context.db.all<Record<string, unknown>>(query.sql, query.params)
    return json({ photographers: rows.map((row) => photographerRowToApi(row)) }, 200, headers)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
}

async function handleAdminCreateCrmPhotographer(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const validated = validatePhotographerBody(body)
  if (!validated.ok) return json({ error: validated.error ?? 'invalid' }, 400, headers)
  const id = crypto.randomUUID()
  const statement = photographerInsertStatement({ id, values: validated.values!, now: nowIso() })
  try {
    await context.db.run(statement.sql, statement.params)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  const row = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_photographers WHERE id = ? LIMIT 1', [id])
  return json({ photographer: photographerRowToApi(row) }, 201, headers)
}

async function handleAdminUpdateCrmPhotographer(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const existing = await context.db.first<{ id: string }>('SELECT id FROM crm_photographers WHERE id = ? LIMIT 1', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  const validated = validatePhotographerBody(body, { partial: true })
  if (!validated.ok) return json({ error: validated.error ?? 'invalid' }, 400, headers)
  const plan = photographerUpdateStatement(validated.values!, id, nowIso())
  if (!plan.ok) return json({ error: plan.error ?? 'nothing_to_update' }, 400, headers)
  try {
    await context.db.run(plan.sql!, plan.params!)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  const row = await context.db.first<Record<string, unknown>>('SELECT * FROM crm_photographers WHERE id = ? LIMIT 1', [id])
  return json({ photographer: photographerRowToApi(row) }, 200, headers)
}

async function handleAdminDeleteCrmPhotographer(context: RouteContext, id: string): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const admin = await requireAdminUser(context)
  if (admin instanceof Response) return admin
  const existing = await context.db.first<{ id: string }>('SELECT id FROM crm_photographers WHERE id = ? LIMIT 1', [id])
  if (!existing) return json({ error: 'not_found' }, 404, headers)
  // Hard delete, because nothing references the row: a client stores its photo folder as
  // a workflow answer (free text), so retiring a directory entry cannot orphan or
  // rewrite a client. Deactivating is what the Team toggle does instead.
  try {
    await context.db.run('DELETE FROM crm_photographers WHERE id = ?', [id])
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  return json({ ok: true }, 200, headers)
}

async function handleCreateOwnerEnquiry(context: RouteContext): Promise<Response> {
  const headers = corsHeaders(context.request, context.env)
  const allowed = await checkRateLimit(context.db, `owner-enquiry:ip:${await sha256Hex(requestIp(context.request))}`, 10, 10 * 60)
  if (!allowed) return json({ error: 'rate_limited' }, 429, headers)
  let body: Record<string, unknown>
  try {
    body = await readJson(context.request)
  } catch {
    return json({ error: 'invalid_json' }, 400, headers)
  }
  // Honeypot: a filled company_website is a bot. Answer as if it worked; store nothing.
  if (isHoneypotFilled(body.company_website)) {
    return json({ ok: true, clientId: null }, 200, headers)
  }
  const validated = validateOwnerEnquiry(body)
  if (!validated.ok) return json({ error: validated.error ?? 'invalid', field: validated.field }, 400, headers)
  const values = validated.values!
  const id = crypto.randomUUID()
  const now = nowIso()
  // Route through the city's first-call agent; the agent identity is never returned.
  const firstCall = firstCallAgentQuery(String(values.city))
  const route = routeForCity(await context.db.first<{ id: string }>(firstCall.sql, firstCall.params))
  const insert = clientInsertStatement({ id, values, now, routingStatus: route.routingStatus, agentId: route.agentId, createdBy: null, source: 'website', stage: 'new', status: 'active' })
  if (!insert.ok) return json({ error: insert.error ?? 'invalid' }, 400, headers)
  try {
    await context.db.run(insert.sql!, insert.params!)
  } catch (error) {
    return databaseLimitResponse(headers, error, { detail: false }) ?? json({ error: 'internal_error' }, 500, headers)
  }
  const activity = activityInsert({
    id: crypto.randomUUID(), entityId: id, activityType: 'crm_enquiry_received',
    subject: `Owner enquiry — ${values.city}`,
    description: `Goal: ${values.main_goal} · Timing: ${values.timing}`,
    createdBy: null, now,
  })
  if (activity.ok) await context.db.run(activity.sql!, activity.params!)
  return json({ ok: true, clientId: id }, 200, headers)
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
    return databaseLimitResponse(headers, error, { detail: false }) ?? json(publicQueryError(), 500, headers)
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
    const url = new URL(request.url)

    // RN-S5's last half: on the cookieless media host this Worker answers exactly two
    // methods on exactly one path, so no response from that hostname can carry a
    // Set-Cookie whatever the router grows later. Unset `MEDIA_HOST` returns
    // 'not-media-host' for every request, which is today's behaviour byte for byte —
    // that is what lets this ship before the DNS record exists.
    const hostDecision = mediaHostDecision({
      hostname: url.hostname,
      mediaHost: env.MEDIA_HOST,
      method: request.method,
      pathname: url.pathname,
    })
    if (hostDecision === 'refuse') {
      // 404 rather than 403: on a host with no routes, confirming that a route exists
      // but is closed is information the host has no reason to give.
      return json({ error: 'not_found' }, 404, { 'Cache-Control': 'no-store', Vary: 'Origin' })
    }

    // See mediaHostDecision: the preflight is answered from the media allowlist only, so
    // this origin never sends Access-Control-Allow-Credentials the API host's
    // corsHeaders() would.
    if (hostDecision === 'media-preflight') {
      return new Response(null, {
        status: 204,
        headers: {
          ...mediaCorsHeaders({
            origin: request.headers.get('Origin') ?? undefined,
            allowedOrigins: allowedOrigins(env),
          }),
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Max-Age': '600',
        },
      })
    }

    const headers = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })

    // A media byte has no use for the database, and depending on it would import
    // RN-S10's failure class into the gallery: on 2026-12-03 a D1 write-quota day made
    // login return 500, and the media host exists precisely to keep the byte path
    // boring. `handleMediaObject` reads `env` and `request` only, so the adapter it is
    // handed here is one that refuses rather than one that pretends.
    if (hostDecision === 'media-read') {
      const context: RouteContext = { request, env, url, db: mediaOnlyAdapter }
      return await handleMediaObject(context, url.pathname.slice('/media/'.length))
    }

    if (!env.DB) return json({ error: 'd1_binding_missing' }, 503, headers)

    const db = createD1Adapter(env.DB)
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
        // Each deployment names itself from its environment: staging keeps its
        // historical name and the prod bundle stops answering with it (the prod
        // deploy probe failed on exactly this before the name was derived).
        const service = String(env.ENVIRONMENT ?? '') === 'production' ? 'restnest-prod-api' : 'restnest-staging-api'
        return json({ ok: true, service, environment: env.ENVIRONMENT ?? 'unset' }, 200, headers)
      }

      if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/media/')) {
        return await handleMediaObject(context, url.pathname.slice('/media/'.length))
      }

      if (url.pathname === '/auth/login' && request.method === 'POST') return await handleLogin(context)
      if (url.pathname === '/auth/logout' && request.method === 'POST') return await handleLogout(context)
      if (url.pathname === '/auth/me' && request.method === 'GET') return await handleMe(context)
      if (url.pathname === '/auth/request-reset' && request.method === 'POST') return await handleRequestReset(context)
      if (url.pathname === '/auth/reset-password' && request.method === 'POST') return await handleResetPassword(context)
      if (url.pathname === '/auth/bridge' && request.method === 'POST') return await handleBridge(context)

      if (url.pathname === '/guest/request-code' && request.method === 'POST') return await handleGuestRequestCode(context)
      if (url.pathname === '/guest/verify' && request.method === 'POST') return await handleGuestVerify(context)

      if (url.pathname === '/api/tables' && request.method === 'GET') return await handleAdminTables(context)

      if (url.pathname === '/api/properties' && request.method === 'GET') return await listProperties(context)
      if (url.pathname.startsWith('/api/properties/') && url.pathname.endsWith('/access') && request.method === 'POST') {
        const slug = decodeURIComponent(url.pathname.replace('/api/properties/', '').replace(/\/access$/, ''))
        return await handlePropertyAccessVerify(context, slug)
      }
      if (url.pathname.startsWith('/api/properties/') && request.method === 'GET') {
        const slug = decodeURIComponent(url.pathname.replace('/api/properties/', ''))
        return await getPropertyDetail(context, slug)
      }

      if (url.pathname === '/admin/properties' && request.method === 'GET') return await handleAdminProperties(context)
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

      // Content automation. The panel's endpoints are session-gated; the three
      // /jobs/* routes below are the runner's, and they answer to the runner
      // token instead of a cookie. Order matters: the /jobs/claim literal has to
      // be matched before the /jobs/:id prefixes.
      if (url.pathname === '/admin/content/topics' && request.method === 'GET') return await handleContentTopics(context)
      if (url.pathname === '/admin/content/topics' && request.method === 'POST') return await handleCreateTopic(context)
      if (url.pathname === '/admin/content/topics/ingest' && request.method === 'POST') return await handleContentTopicIngest(context)
      if (url.pathname === '/admin/content/articles' && request.method === 'GET') return await handleContentArticles(context)
      if (url.pathname === '/admin/content/settings' && request.method === 'GET') return await handleContentSettingsGet(context)
      if (url.pathname === '/admin/content/settings' && request.method === 'PUT') return await handleContentSettingsPut(context)
      if (url.pathname === '/admin/content/properties/brief' && request.method === 'GET') return await handleContentPropertiesBrief(context)
      if (url.pathname === '/admin/content/generate' && request.method === 'POST') return await handleContentGenerate(context)
      if (url.pathname === '/admin/content/generate-weekly' && request.method === 'POST') return await handleContentGenerateWeekly(context)
      if (url.pathname === '/admin/content/jobs' && request.method === 'GET') return await handleContentJobs(context)
      if (url.pathname === '/admin/content/jobs/claim' && request.method === 'POST') return await handleContentJobClaim(context)
      if (url.pathname === '/admin/content/covers' && request.method === 'POST') return await handleContentCoverUpload(context)
      if (url.pathname.startsWith('/admin/content/jobs/') && url.pathname.endsWith('/complete') && request.method === 'POST') {
        return await handleContentJobComplete(context, decodeURIComponent(url.pathname.replace('/admin/content/jobs/', '').replace(/\/complete$/, '')))
      }
      if (url.pathname.startsWith('/admin/content/jobs/') && url.pathname.endsWith('/fail') && request.method === 'POST') {
        return await handleContentJobFail(context, decodeURIComponent(url.pathname.replace('/admin/content/jobs/', '').replace(/\/fail$/, '')))
      }
      if (url.pathname === '/admin/content/publications' && request.method === 'GET') return await handleContentPublications(context)
      if (url.pathname === '/admin/content/publications/claim' && request.method === 'POST') return await handleContentPublicationClaim(context)
      if (url.pathname.startsWith('/admin/content/publications/') && url.pathname.endsWith('/complete') && request.method === 'POST') {
        return await handleContentPublicationComplete(context, decodeURIComponent(url.pathname.replace('/admin/content/publications/', '').replace(/\/complete$/, '')))
      }
      if (url.pathname.startsWith('/admin/content/publications/') && url.pathname.endsWith('/fail') && request.method === 'POST') {
        return await handleContentPublicationFail(context, decodeURIComponent(url.pathname.replace('/admin/content/publications/', '').replace(/\/fail$/, '')))
      }
      if (url.pathname.startsWith('/admin/content/publications/') && url.pathname.endsWith('/retry') && request.method === 'POST') {
        return await handleContentPublicationRetry(context, decodeURIComponent(url.pathname.replace('/admin/content/publications/', '').replace(/\/retry$/, '')))
      }
      if (url.pathname.startsWith('/admin/content/articles/') && url.pathname.endsWith('/transition') && request.method === 'POST') {
        return await handleContentArticleTransition(context, decodeURIComponent(url.pathname.replace('/admin/content/articles/', '').replace(/\/transition$/, '')))
      }
      if (url.pathname.startsWith('/admin/content/articles/') && request.method === 'GET') {
        return await handleContentArticle(context, decodeURIComponent(url.pathname.replace('/admin/content/articles/', '')))
      }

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

      // Owner CRM. Suffix routes (/workflow, /stage, /notes, /status, /activities)
      // are matched before the bare /crm/clients/ prefix so an id is never mistaken
      // for a suffix; the /admin/crm/* literals precede any prefix match.
      if (url.pathname === '/crm/steps' && request.method === 'GET') return await handleCrmSteps(context)
      if (url.pathname === '/crm/clients' && request.method === 'GET') return await handleCrmClients(context)
      if (url.pathname === '/crm/clients' && request.method === 'POST') return await handleCreateCrmClient(context)
      if (url.pathname.startsWith('/crm/clients/') && url.pathname.endsWith('/workflow') && request.method === 'PUT') {
        return await handleCrmWorkflow(context, decodeURIComponent(url.pathname.replace('/crm/clients/', '').replace(/\/workflow$/, '')))
      }
      if (url.pathname.startsWith('/crm/clients/') && url.pathname.endsWith('/stage') && request.method === 'POST') {
        return await handleCrmStage(context, decodeURIComponent(url.pathname.replace('/crm/clients/', '').replace(/\/stage$/, '')))
      }
      if (url.pathname.startsWith('/crm/clients/') && url.pathname.endsWith('/notes') && request.method === 'POST') {
        return await handleCrmNotes(context, decodeURIComponent(url.pathname.replace('/crm/clients/', '').replace(/\/notes$/, '')))
      }
      if (url.pathname.startsWith('/crm/clients/') && url.pathname.endsWith('/status') && request.method === 'POST') {
        return await handleCrmStatus(context, decodeURIComponent(url.pathname.replace('/crm/clients/', '').replace(/\/status$/, '')))
      }
      if (url.pathname.startsWith('/crm/clients/') && url.pathname.endsWith('/activities') && request.method === 'GET') {
        return await handleCrmClientActivities(context, decodeURIComponent(url.pathname.replace('/crm/clients/', '').replace(/\/activities$/, '')))
      }
      if (url.pathname.startsWith('/crm/clients/') && request.method === 'GET') {
        return await handleCrmClient(context, decodeURIComponent(url.pathname.replace('/crm/clients/', '')))
      }
      if (url.pathname.startsWith('/crm/clients/') && request.method === 'PATCH') {
        return await handleUpdateCrmClient(context, decodeURIComponent(url.pathname.replace('/crm/clients/', '')))
      }
      if (url.pathname === '/admin/crm/agents' && request.method === 'GET') return await handleAdminCrmAgents(context)
      if (url.pathname === '/admin/crm/agents' && request.method === 'POST') return await handleAdminCreateCrmAgent(context)
      if (url.pathname.startsWith('/admin/crm/agents/') && request.method === 'PATCH') {
        return await handleAdminUpdateCrmAgent(context, decodeURIComponent(url.pathname.replace('/admin/crm/agents/', '')))
      }
      if (url.pathname.startsWith('/admin/crm/agents/') && request.method === 'DELETE') {
        return await handleAdminDeleteCrmAgent(context, decodeURIComponent(url.pathname.replace('/admin/crm/agents/', '')))
      }
      if (url.pathname === '/admin/crm/routing' && request.method === 'GET') return await handleAdminCrmRouting(context)
      if (url.pathname.startsWith('/admin/crm/routing/') && request.method === 'PUT') {
        return await handleAdminSetCrmRouting(context, decodeURIComponent(url.pathname.replace('/admin/crm/routing/', '')))
      }
      // Sales overview and the photographer directory. Both literals come before the
      // /crm/clients/ prefix match above can never reach them, and neither path has a
      // suffix route, so no id can be mistaken for a segment.
      if (url.pathname === '/crm/overview' && request.method === 'GET') return await handleCrmOverview(context)
      if (url.pathname === '/crm/photographers' && request.method === 'GET') return await handleCrmPhotographers(context)
      if (url.pathname === '/admin/crm/photographers' && request.method === 'GET') return await handleAdminCrmPhotographers(context)
      if (url.pathname === '/admin/crm/photographers' && request.method === 'POST') return await handleAdminCreateCrmPhotographer(context)
      if (url.pathname.startsWith('/admin/crm/photographers/') && request.method === 'PATCH') {
        return await handleAdminUpdateCrmPhotographer(context, decodeURIComponent(url.pathname.replace('/admin/crm/photographers/', '')))
      }
      if (url.pathname.startsWith('/admin/crm/photographers/') && request.method === 'DELETE') {
        return await handleAdminDeleteCrmPhotographer(context, decodeURIComponent(url.pathname.replace('/admin/crm/photographers/', '')))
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
      if (url.pathname === '/api/owner-enquiries' && request.method === 'POST') return await handleCreateOwnerEnquiry(context)
      if (url.pathname === '/api/subscribers' && request.method === 'POST') return await handleSubscribe(context)
      if (url.pathname === '/api/analytics/events' && request.method === 'POST') return await handleAnalyticsEvent(context)
      if (url.pathname === '/api/analytics/consent' && request.method === 'POST') return await handleAnalyticsConsent(context)

      return json({ error: 'not_found' }, 404, headers)
    } catch (error) {
      // RN-S2: this catch-all wraps every public route, so the thrown text is
      // the most reachable D1/JS internals an anonymous caller can get. The code
      // stays for the operator's own logs.
      //
      // It was not, in fact, staying anywhere: the comment named a log and no line wrote to
      // it, so a public route that threw left nothing behind but a bare 500 and no way to
      // find out why. The text now goes to the platform log, which is where an operator can
      // reach it without ever seeing the response. A daily-limit failure still gets its own
      // 503 rather than landing here as `internal_error`.
      const limited = databaseLimitResponse(headers, error, { detail: false })
      if (limited) return limited
      console.error('[restnest] unhandled public route error:', errorDetail(error))
      return json({ error: 'internal_error' }, 500, headers)
    }
  },
}
