// Content automation for /admin/content/* (restnest-main worker).
//
// Everything that decides *what may happen* to a draft lives here as pure
// functions, so the editorial rules are covered by scripts/content-automation.test.mjs
// against node:sqlite instead of only by the live handlers. The handlers in
// index.ts do authentication, parameter reading and SQL execution; they ask this
// module what is allowed.
//
// Two rules are load-bearing and are stated in code, not in a comment:
//
//   ADR-004  Automation may prepare a draft and ask for review. It may never
//            approve one, and it may never publish one. `planTransition` derives
//            the actor from the action, and 'automation' has no path to APPROVED.
//            Storing approval_required=false is refused by both this module and
//            the column's CHECK constraint.
//
//   No fake content  A draft only exists because the HudsAI runner brought one
//            back from a real Hermes run. Nothing here generates placeholder
//            copy: the admin-server's deterministic mock is deliberately not
//            ported, because a mock that reaches READY_FOR_REVIEW is one careless
//            approval away from becoming a published article on restnest.ca.

// Bumped 2026-12-05: the brief now supplies real property pages and bans the
// phrasings that made three consecutive drafts open the same way. Because the
// idempotency key is (topic, prompt version), a topic whose previous job already
// finished is free to be queued again under this version -- 0009 made that legal.
//
// Bumped 2026-12-15: the prompt now carries the brand platform ("Private British
// Columbia"), the five tonal qualities, the expanded banned-phrase list, the
// four-question test and the Journal-as-editorial direction, all drawn from the
// Blanc Page brand strategy (docs/content-engine/RESTNEST_BRAND_GUIDELINES.md).
// A topic drafted under an older version stays legal to queue again under this one.
export const PROMPT_VERSION = '2026-12-15.1'

/** Provider the runner uses when it does not report one. */
export const DEFAULT_PROVIDER = 'hudsai'
export const DEFAULT_MODEL = 'hermes-agent'

/** A claimed job whose runner died goes back to the queue after this long. */
export const STALE_JOB_SECONDS = 900

export const LIMITS = {
  title: 200,
  slug: 120,
  excerpt: 240,
  metaTitle: 60,
  metaDescription: 155,
  body: 120000,
  brandVoice: 2000,
  sources: 10,
  keywords: 20,
  errorText: 500,
}

export const CONTENT_STATES = [
  'IDEA',
  'PLANNED',
  'RESEARCHING',
  'GENERATING',
  'DRAFT',
  'VALIDATING',
  'FAILED_VALIDATION',
  'READY_FOR_REVIEW',
  'REVISION_REQUESTED',
  'REJECTED',
  'APPROVED',
  'SCHEDULED',
  'PUBLISHED',
  'ARCHIVED',
]

const AUTOMATION_TRANSITIONS = {
  IDEA: ['PLANNED'],
  PLANNED: ['RESEARCHING'],
  RESEARCHING: ['GENERATING'],
  GENERATING: ['DRAFT', 'FAILED_VALIDATION'],
  DRAFT: ['VALIDATING'],
  VALIDATING: ['READY_FOR_REVIEW', 'FAILED_VALIDATION'],
  FAILED_VALIDATION: ['GENERATING'],
  READY_FOR_REVIEW: [],
  REVISION_REQUESTED: ['GENERATING'],
  REJECTED: [],
  APPROVED: ['SCHEDULED'],
  SCHEDULED: ['PUBLISHED'],
  PUBLISHED: [],
  ARCHIVED: [],
}

const HUMAN_TRANSITIONS = {
  IDEA: ['PLANNED'],
  PLANNED: ['RESEARCHING'],
  RESEARCHING: ['GENERATING'],
  GENERATING: ['DRAFT', 'FAILED_VALIDATION'],
  DRAFT: ['VALIDATING', 'READY_FOR_REVIEW'],
  VALIDATING: ['READY_FOR_REVIEW', 'FAILED_VALIDATION'],
  // The panel offers `revise` from FAILED_VALIDATION as well, so a human can fix
  // a rejected draft by hand instead of paying for another generation.
  FAILED_VALIDATION: ['DRAFT', 'GENERATING'],
  READY_FOR_REVIEW: ['APPROVED', 'REVISION_REQUESTED', 'REJECTED'],
  // RN-S29: the admin-server engine let a human move REVISION_REQUESTED only to
  // READY_FOR_REVIEW or REJECTED, yet its own `revise` action asserted a move to
  // DRAFT -- so the panel's "save my edits" button could never succeed. The
  // editorial meaning of `revise` is the DRAFT hop, so the table now says that.
  REVISION_REQUESTED: ['DRAFT', 'READY_FOR_REVIEW', 'REJECTED'],
  REJECTED: ['IDEA'],
  APPROVED: ['SCHEDULED'],
  SCHEDULED: ['PUBLISHED'],
  PUBLISHED: ['ARCHIVED'],
  ARCHIVED: [],
}

/** Actions that only a signed-in human may trigger, whatever the UI sends. */
export const HUMAN_ACTIONS = ['request_revision', 'reject', 'revise', 'approve', 'publish']
export const AUTOMATION_ACTIONS = ['submit', 'schedule']
export const ACTIONS = [...HUMAN_ACTIONS, ...AUTOMATION_ACTIONS]

export class ContentTransitionError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ContentTransitionError'
  }
}

export function actorForAction(action) {
  return HUMAN_ACTIONS.includes(action) ? 'human' : 'automation'
}

export function requiresHumanApproval(to) {
  return to === 'APPROVED' || to === 'PUBLISHED'
}

export function canTransition(from, to, actor, context = {}) {
  if (!CONTENT_STATES.includes(from) || !CONTENT_STATES.includes(to)) return false
  if (actor === 'automation' && to === 'APPROVED') return false
  if (to === 'APPROVED' && !context.reviewerId) return false
  if (to === 'PUBLISHED' && !context.hasApproval) return false
  const allowed = actor === 'automation' ? AUTOMATION_TRANSITIONS[from] : HUMAN_TRANSITIONS[from]
  return (allowed || []).includes(to)
}

export function assertTransition(from, to, actor, context = {}) {
  if (!canTransition(from, to, actor, context)) {
    throw new ContentTransitionError(`${actor} cannot move article from ${from} to ${to}`)
  }
}

// --- small helpers ---------------------------------------------------------

export function text(value, max = LIMITS.title) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

/** List columns are TEXT holding JSON in D1; readers must never see a string. */
export function jsonList(value) {
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string')
  if (typeof value !== 'string' || value.trim() === '') return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function jsonObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    try {
      const parsed = JSON.parse(value)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      // A corrupt report is reported as empty, never thrown at the panel.
    }
  }
  return {}
}

export const toJsonText = (value) => JSON.stringify(value ?? null)

export function booleanFlag(value) {
  return value === true || value === 1 || value === '1' || value === 'true'
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LIMITS.slug)
}

/** `salt` is injected so the tests stay deterministic. */
export function uniqueSlug(base, salt = '') {
  const suffix = String(salt || Date.now().toString(36).slice(-6)).replace(/[^a-z0-9]/gi, '').slice(-6)
  return `${slugify(base) || 'article'}-${suffix || 'draft'}`
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function normalizeDomain(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^\.+/, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
    .trim()
}

/**
 * A source is usable for factual claims only when its host is the approved
 * domain or a subdomain of it, matched on host boundaries -- 'nic.ca' must not
 * be admitted by an approval for 'ca'.
 */
export function isApprovedUrl(url, domains) {
  const host = hostOf(url)
  if (!host) return false
  const clean = (domains || []).map(normalizeDomain).filter(Boolean)
  // Suffix matching needs a real domain to stand on: `ca` is a TLD, and treating
  // it as a suffix would admit nic.ca, gov.ca and every other second-level host.
  return clean.some((domain) => host === domain || (domain.includes('.') && host.endsWith(`.${domain}`)))
}

export function safeUrl(value) {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString()
  } catch {
    return null
  }
}

// --- row shapes ------------------------------------------------------------

export function settingsRow(row) {
  if (!row) return null
  return {
    id: row.id ?? 'default',
    weekly_target: Number(row.weekly_target ?? 5),
    approval_required: true,
    preferred_categories: jsonList(row.preferred_categories),
    target_destinations: jsonList(row.target_destinations),
    preferred_word_count: Number(row.preferred_word_count ?? 1200),
    generation_enabled: booleanFlag(row.generation_enabled),
    auto_publish_enabled: booleanFlag(row.auto_publish_enabled),
    cost_limit: Number(row.cost_limit ?? 0),
    default_language: row.default_language || 'en',
    brand_voice: row.brand_voice ?? null,
    approved_source_domains: jsonList(row.approved_source_domains),
    image_license: row.image_license ?? null,
    updated_at: row.updated_at ?? null,
    updated_by: row.updated_by ?? null,
  }
}

/**
 * The one warning class the auto-publish gate tolerates. It is configuration
 * status -- no citable domains have been approved yet -- rather than a defect
 * in the draft, and with the production approved_source_domains empty it would
 * otherwise block auto-publish forever.
 */
export const AUTO_PUBLISH_CONFIG_WARNING_PREFIX = 'No approved source domains are configured'

export function blockingWarnings(warnings = []) {
  const list = Array.isArray(warnings) ? warnings : []
  return list.filter((warning) => !String(warning).startsWith(AUTO_PUBLISH_CONFIG_WARNING_PREFIX))
}

/**
 * The brand gate. Auto-publish needs every condition: production only, the
 * setting switched on, validation passed, and zero blocking warnings. A draft
 * that failed validation or carries a real warning still waits for a human.
 */
export function autoApproveDecision({ passed, warnings, autoPublishEnabled, production }) {
  return Boolean(production && autoPublishEnabled && passed && blockingWarnings(warnings).length === 0)
}

/**
 * Validate one topic-gen candidate before it enters the queue. The dedupe key
 * is the trimmed lowercase title; the destination must be a real palette key
 * (never the 'default' fallback), and every related property must be a known
 * property id -- an invented backlink dies here, before any draft runs.
 */
export function topicIngestValues({ topic = {}, existingKeys = new Set(), knownPropertyIds = new Set() } = {}) {
  const title = text(topic?.title, LIMITS.title)
  if (!title || title.length < 8) return { ok: false, error: 'title_too_short' }
  const key = title.toLowerCase()
  if (existingKeys.has(key)) return { ok: false, error: 'duplicate_title', key }
  const destination = normalizePlace(topic?.destination)
  if (destination && (!DESTINATION_DIRECTIONS[destination] || destination === 'default')) {
    return { ok: false, error: 'unknown_destination', key, destination }
  }
  const related = (Array.isArray(topic?.related_property_ids) ? topic.related_property_ids : [])
    .filter((item) => typeof item === 'string' && item.trim() !== '')
    .slice(0, 8)
  for (const propertyId of related) {
    if (!knownPropertyIds.has(propertyId)) return { ok: false, error: 'unknown_property', key, propertyId }
  }
  const keywords = (Array.isArray(topic?.supporting_keywords) ? topic.supporting_keywords : [])
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, LIMITS.keywords)
  return {
    ok: true,
    key,
    values: {
      title,
      description: text(topic?.description, 2000),
      target_keyword: text(topic?.target_keyword, 200) || null,
      supporting_keywords: keywords,
      search_intent: text(topic?.search_intent, 200) || null,
      destination: destination || null,
      related_property_ids: related,
    },
  }
}

export function topicRow(row) {
  if (!row) return null
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    target_keyword: row.target_keyword ?? null,
    supporting_keywords: jsonList(row.supporting_keywords),
    search_intent: row.search_intent ?? null,
    destination: row.destination ?? null,
    status: row.status,
    planned_date: row.planned_date ?? null,
    opportunity_score: row.opportunity_score ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function articleRow(row) {
  if (!row) return null
  return {
    id: row.id,
    topic_id: row.topic_id ?? null,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt ?? '',
    status: row.status,
    source_type: row.source_type,
    auto_approved: booleanFlag(row.auto_approved),
    language: row.language,
    category: row.category ?? null,
    target_keyword: row.target_keyword ?? null,
    supporting_keywords: jsonList(row.supporting_keywords),
    meta_title: row.meta_title ?? null,
    meta_description: row.meta_description ?? null,
    blog_post_id: row.blog_post_id ?? null,
    approved_by: row.approved_by ?? null,
    approved_at: row.approved_at ?? null,
    published_at: row.published_at ?? null,
    scheduled_at: row.scheduled_at ?? null,
    image_license: row.image_license ?? null,
    validation_report: jsonObject(row.validation_report),
    created_at: row.created_at,
    updated_at: row.updated_at,
    // Joined by the handler, absent on a plain row read.
    content_generation_jobs: row.jobs ?? null,
    content_topics: row.topic_title
      ? { title: row.topic_title, target_keyword: row.topic_keyword ?? null }
      : null,
    content_reviews: Array.isArray(row.reviews) ? row.reviews : null,
  }
}

export function jobRow(row) {
  if (!row) return null
  return {
    id: row.id,
    topic_id: row.topic_id ?? null,
    article_id: row.article_id ?? null,
    status: row.status,
    provider: row.provider,
    model: row.model ?? null,
    prompt_version: row.prompt_version,
    attempt_count: Number(row.attempt_count ?? 0),
    token_usage: Number(row.token_usage ?? 0),
    estimated_cost: Number(row.estimated_cost ?? 0),
    last_error: row.last_error ?? null,
    claimed_at: row.claimed_at ?? null,
    started_at: row.started_at ?? null,
    completed_at: row.completed_at ?? null,
    created_at: row.created_at,
    topic_title: row.topic_title ?? null,
  }
}

// --- queue queries ---------------------------------------------------------

/**
 * The head of the queue.
 *
 * `attempt_count` travels with the id because the caller has to separate two
 * outcomes that both look like "nothing to do": another runner took the row
 * first, or the row has used its attempts and can never be claimed again. The
 * selection is deliberately unfiltered -- a `WHERE attempt_count < max` here
 * would hide an exhausted row at the front of the queue forever, and since the
 * ordering is by `created_at`, every healthy job behind it would starve in
 * silence. That starvation is not hypothetical: it is what three lost claim
 * responses do to a queue under the previous accounting.
 */
export function oldestQueuedJob() {
  return {
    sql: `SELECT "id", "attempt_count" FROM "content_generation_jobs"
           WHERE "status" = 'queued'
           ORDER BY "created_at" ASC
           LIMIT 1`,
    params: [],
  }
}

/**
 * The claim itself. `status = 'queued'` in the WHERE makes it atomic: two
 * runners that picked the same candidate both send this, and only one gets
 * changes === 1 back. D1 gives no cross-statement transaction, so this guard --
 * not a SELECT-then-UPDATE pair -- is what stops a double generation.
 *
 * It no longer touches `attempt_count`. A claim that succeeds server-side but
 * whose response never reaches the runner -- 79 aborted claims in the 24,598 the
 * staging log holds for 2026-12-05 to 12-10, one poll in 311 -- used to spend one
 * of the three attempts on a generation that never started, and after three of them
 * a topic died quietly. Attempts are counted by reportOutcomeJobQuery instead, which
 * only ever runs when a runner had a job in hand and produced a result for it. The
 * guard below stays as a belt: a row at the cap must not be claimed even though
 * nothing should leave it in `queued` at that count any more.
 */
export function claimJobQuery(id, now, maxAttempts = 3) {
  return {
    sql: `UPDATE "content_generation_jobs"
             SET "status" = 'running', "claimed_at" = ?, "started_at" = COALESCE("started_at", ?),
                 "updated_at" = ?
           WHERE "id" = ? AND "status" = 'queued' AND "attempt_count" < ?`,
    params: [now, now, now, id, maxAttempts],
  }
}

/**
 * Read-before-write companion to reapStaleJobsQuery. The poll runs every 20
 * seconds (~4,100 times a day) and the queue is normally empty, so the update
 * used to write nothing while still consuming a D1 write on every single poll --
 * against a free-tier budget that is account-wide and has already blocked this
 * database once. Ask first; only write when there is something to reap.
 */
export function hasStaleJobQuery(olderThanIso) {
  return {
    sql: `SELECT 1 AS one FROM "content_generation_jobs"
           WHERE "status" = 'running' AND "claimed_at" IS NOT NULL AND "claimed_at" < ?
           LIMIT 1`,
    params: [olderThanIso],
  }
}

/** A runner that died mid-job must not wedge the queue forever. */
export function reapStaleJobsQuery(now, olderThanIso, seconds = STALE_JOB_SECONDS) {
  return {
    sql: `UPDATE "content_generation_jobs"
             SET "status" = 'queued', "claimed_at" = NULL, "updated_at" = ?,
                 "last_error" = COALESCE("last_error", 'claim expired without a result')
           WHERE "status" = 'running' AND "claimed_at" IS NOT NULL AND "claimed_at" < ?`,
    params: [now, olderThanIso],
  }
}

/**
 * Retire a row that is `queued` but can no longer be claimed. With the claim no
 * longer counting attempts this should only happen to rows written by the old
 * accounting, but it is also the only place the condition can be made visible:
 * leaving such a row in `queued` would report a queue that has work in it while
 * nothing can ever take it.
 */
export function terminaliseExhaustedJobQuery(id, now, maxAttempts = 3) {
  return {
    sql: `UPDATE "content_generation_jobs"
             SET "status" = 'failed', "completed_at" = ?, "updated_at" = ?,
                 "last_error" = COALESCE(NULLIF("last_error", ''), 'attempts exhausted without a report')
           WHERE "id" = ? AND "status" = 'queued' AND "attempt_count" >= ?`,
    params: [now, now, id, maxAttempts],
  }
}

/**
 * What a runner reports back for a job it actually held: the draft path calls
 * this through the 422 branch, the failure path through POST /fail. This is the
 * only place an attempt is counted, so an aborted claim costs the queue nothing
 * but the stale window. `status = 'running'` keeps a reaped row from being
 * resurrected by a late report.
 */
export function reportOutcomeJobQuery(id, now, errorText, nextStatus) {
  return {
    sql: `UPDATE "content_generation_jobs"
             SET "status" = ?, "attempt_count" = "attempt_count" + 1, "claimed_at" = NULL,
                 "last_error" = ?, "updated_at" = ?, "completed_at" = ?
           WHERE "id" = ? AND "status" = 'running'`,
    params: [nextStatus, errorText, now, nextStatus === 'failed' ? now : null, id],
  }
}

/**
 * The idle poll's `queued` figure, counted the way the caller can actually act
 * on: rows a claim can still take. An exhausted row would otherwise keep the
 * panel saying "1 queued" while every claim returns nothing.
 */
export function claimableQueuedCountQuery(maxAttempts = 3) {
  return {
    sql: `SELECT COUNT(*) AS count FROM "content_generation_jobs"
           WHERE "status" = 'queued' AND "attempt_count" < ?`,
    params: [maxAttempts],
  }
}

export function isStale(claimedAtIso, nowMs, seconds = STALE_JOB_SECONDS) {
  if (!claimedAtIso) return false
  const claimed = Date.parse(claimedAtIso)
  if (!Number.isFinite(claimed)) return true
  return nowMs - claimed > seconds * 1000
}

export function jobIdempotencyKey(topicId, promptVersion = PROMPT_VERSION) {
  return `generate-${topicId}-${promptVersion}`
}

// --- publication queue -----------------------------------------------------
//
// content_publication_jobs is the phase-7 bridge between a publish and the live
// site. On staging a publish flips the D1 blog_posts row in the same request and
// records a 'success' row for the audit trail, so no queued row is ever created
// there. On production (D-020) the site reads Supabase blog_posts, the Worker
// holds no Supabase credential, and the publish enqueues instead: the runner
// claims the job, writes the post with the service key it alone holds, and
// reports back. These queries are the publication twin of the generation ones
// above, with the same accounting: a claim spends nothing, a report counts an
// attempt, and a stale running row goes back to the queue rather than wedging it.

export const PUBLICATION_MAX_ATTEMPTS = 3

export function publicationJobRow(row) {
  if (!row) return null
  return {
    id: row.id,
    article_id: row.article_id ?? null,
    scheduled_at: row.scheduled_at ?? null,
    status: row.status,
    attempts: Number(row.attempts ?? 0),
    published_at: row.published_at ?? null,
    last_error: row.last_error ?? null,
    claimed_at: row.claimed_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at ?? null,
    // Joined by the list handler, absent on a plain row read.
    slug: row.slug ?? null,
    title: row.title ?? null,
  }
}

export function oldestQueuedPublicationJob() {
  return {
    sql: `SELECT "id", "attempts" FROM "content_publication_jobs"
           WHERE "status" = 'queued'
           ORDER BY "created_at" ASC
           LIMIT 1`,
    params: [],
  }
}

/** Atomic like the generation claim: only the runner whose UPDATE matched holds the job. */
export function claimPublicationJobQuery(id, now, maxAttempts = PUBLICATION_MAX_ATTEMPTS) {
  return {
    sql: `UPDATE "content_publication_jobs"
             SET "status" = 'running', "claimed_at" = ?, "updated_at" = ?
           WHERE "id" = ? AND "status" = 'queued' AND "attempts" < ?`,
    params: [now, now, id, maxAttempts],
  }
}

export function hasStalePublicationJobQuery(olderThanIso) {
  return {
    sql: `SELECT 1 AS one FROM "content_publication_jobs"
           WHERE "status" = 'running' AND "claimed_at" IS NOT NULL AND "claimed_at" < ?
           LIMIT 1`,
    params: [olderThanIso],
  }
}

export function reapStalePublicationJobsQuery(now, olderThanIso) {
  return {
    sql: `UPDATE "content_publication_jobs"
             SET "status" = 'queued', "claimed_at" = NULL, "updated_at" = ?,
                 "last_error" = COALESCE("last_error", 'claim expired without a result')
           WHERE "status" = 'running' AND "claimed_at" IS NOT NULL AND "claimed_at" < ?`,
    params: [now, olderThanIso],
  }
}

/** The only place a publication attempt is counted. Guarded on status='running'
 * so a late report cannot resurrect a reaped row; success stamps published_at. */
export function reportPublicationOutcomeQuery(id, now, errorText, nextStatus) {
  return {
    sql: `UPDATE "content_publication_jobs"
             SET "status" = ?, "attempts" = "attempts" + 1, "claimed_at" = NULL,
                 "last_error" = ?, "updated_at" = ?, "published_at" = ?
           WHERE "id" = ? AND "status" = 'running'`,
    params: [nextStatus, errorText, now, nextStatus === 'success' ? now : null, id],
  }
}

export function publicationQueuedCountQuery(maxAttempts = PUBLICATION_MAX_ATTEMPTS) {
  return {
    sql: `SELECT COUNT(*) AS count FROM "content_publication_jobs"
           WHERE "status" = 'queued' AND "attempts" < ?`,
    params: [maxAttempts],
  }
}

/**
 * Weekly batch sizing. `generatedThisWeek` counts automation drafts created in
 * the last seven days, exactly as the admin-server route did.
 */
export function weeklyPlan({ weeklyTarget = 5, generatedThisWeek = 0, eligibleTopics = 0 }) {
  const target = Math.max(0, Math.floor(Number(weeklyTarget) || 0))
  const remaining = Math.max(0, target - Math.max(0, Math.floor(Number(generatedThisWeek) || 0)))
  if (remaining === 0) return { toQueue: 0, skipped: 'weekly target met' }
  const available = Math.max(0, Math.floor(Number(eligibleTopics) || 0))
  if (available === 0) return { toQueue: 0, skipped: 'no eligible topics' }
  return { toQueue: Math.min(remaining, available, target), skipped: null }
}

// --- markdown and internal links -------------------------------------------
//
// The engine's contract with the model is Markdown -- content_articles.body stays
// Markdown so the review panel can edit it -- but blog_posts.content has been HTML
// since the first post was written: the 37 Published rows on staging (read back
// through /api/blog-posts on 2026-12-05) hold 904 <p>, 152 <h2>, 99 <ul> and 340 <li>,
// and every one of them opens with <h1>, <p> or <h2>. The public page injects that
// column through dangerouslySetInnerHTML, so a Markdown body published unchanged
// shows the reader a literal "## Where to stay" with the paragraph breaks swallowed
// by HTML.
//
// markdownToHtml is the seam between the two representations, and it lives in the
// Worker rather than in Next.js so that every consumer of blog_posts.content -- the
// post page, the list cards, the admin editor, a future feed -- sees one format
// instead of two.

// A body counts as authored HTML only when it *opens* like a document fragment.
// All 37 live posts open with a block tag (<h1> 23, <p> 13, <h2> 1), and the panel's
// editor saves what a human typed. A mid-sentence "<img src=x onerror=...>" does not
// qualify, because that is exactly what an injected payload looks like -- and a
// sniff-anywhere rule would let one through untouched.
const OPENS_AS_HTML = /^\s{0,3}<(?:h[1-6]|p|ul|ol|li|blockquote|figure|pre|table|div|img)\b/i

/** True when a body was authored as HTML rather than written in Markdown. */
export function isHtmlBody(value) {
  return OPENS_AS_HTML.test(String(value ?? ''))
}

/**
 * The classic ways an HTML body stops being content. Applied to pass-through bodies
 * only, so a human's markup is preserved exactly unless it carries one of these.
 * This is not a general sanitizer -- escaping (the Markdown path) is the safe
 * default, and this is the narrower door the editor path walks through.
 */
export function hardenHtml(value) {
  return String(value ?? '')
    .replace(/<\s*(script|iframe|object|embed)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|link|meta|form|base)\b[^>]*>/gi, '')
    .replace(/\son[a-z]{2,24}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
}
const FENCE = /^\s*```/
const HEADING = /^(#{1,6})\s+(.+)$/
const RULE = /^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
const BLOCKQUOTE = /^\s{0,3}>\s?(.*)$/
const CODE_PLACEHOLDER = '\u0000'
/** `/properties/<slug>`, optionally written as an absolute URL to our own host. */
const PROPERTY_HREF = /(?:https?:\/\/[^/\s"'()]+)?\/properties\/([a-z0-9][a-z0-9-]*)/gi
/** Same pattern, stateless: `.test()` on a /g regex advances lastIndex. */
const IS_PROPERTY_URL = /(?:https?:\/\/[^/\s"'()]+)?\/properties\/[a-z0-9][a-z0-9-]*/i

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * The only link targets a published article is allowed to carry. Protocol-relative
 * `//host` is refused so `[x](//elsewhere)` cannot become a live outbound link, and
 * a `javascript:` URL never survives escaping in the first place.
 */
export function contentHref(value) {
  const raw = String(value ?? '')
    .trim()
    .replace(/&quot;.*$/, '')
    .replace(/['")\]]+$/, '')
    .replace(/[.,;:]+$/, '')
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  if (/^mailto:/i.test(raw)) return raw
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw
  if (raw.startsWith('#') && raw.length > 1) return raw
  return ''
}

/**
 * Inline span formatting. The source is escaped *first*, which is what makes the
 * pipeline safe to run on model output: a body that contains `<script>` reaches the
 * reader as text rather than as markup. Because escaping already happened, captured
 * code spans are re-emitted verbatim -- escaping them twice would show `&amp;lt;`.
 */
function inlineToHtml(source) {
  const codeSpans = []
  const escaped = escapeHtml(source).replace(/`([^`\n]+)`/g, (_match, code) => {
    codeSpans.push(code)
    return `${CODE_PLACEHOLDER}${codeSpans.length - 1}${CODE_PLACEHOLDER}`
  })
  let out = escaped.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)[^)]*\)/g, (_match, alt, src) => {
    const href = contentHref(src)
    return href ? `<img src="${href}" alt="${alt}" loading="lazy" />` : alt || ''
  })
  out = out.replace(/\[([^\]]+)\]\(\s*([^)\s]+)[^)]*\)/g, (_match, label, src) => {
    const href = contentHref(src)
    return href ? `<a href="${href}">${label}</a>` : label
  })
  out = out
    .replace(/\*\*(?=\S)(.+?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?=\S)([^_\n]+?\S)__/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*(?=\S)([^*\n]+?\S)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_(?=\S)([^_\n]+?\S)_(?=$|[\s).,;:!?])/g, '$1<em>$2</em>')
  return out.replace(/\u0000(\d+)\u0000/g, (_match, index) => `<code>${codeSpans[Number(index)] ?? ''}</code>`)
}

/** `#`/`##` both land on h2: the page header already owns the document's h1. */
function headingLevel(hashes) {
  return Math.min(Math.max(hashes.length, 2), 4)
}

function renderList(entries) {
  const build = (start, indent) => {
    const type = entries[start].type
    const items = []
    let index = start
    while (index < entries.length && entries[index].indent >= indent) {
      const entry = entries[index]
      if (entry.indent > indent) {
        const nested = build(index, entry.indent)
        const tail = items.length > 0 ? items[items.length - 1] : null
        if (tail) items[items.length - 1] = tail.replace(/<\/li>$/, `${nested.html}</li>`)
        else items.push(`<li>${nested.html}</li>`)
        index = nested.index
        continue
      }
      items.push(`<li>${inlineToHtml(entry.text)}</li>`)
      index += 1
    }
    return { html: `<${type}>${items.join('')}</${type}>`, index }
  }
  return build(0, entries[0].indent).html
}

/**
 * Markdown -> the HTML shape blog_posts.content already holds. Unknown syntax is
 * degraded rather than dropped: an unterminated fence, a table or a stray marker
 * becomes a paragraph, because a lost sentence is a worse outcome than an ugly one.
 */
export function markdownToHtml(body, { title = '' } = {}) {
  const source = String(body ?? '').replace(/\r\n?/g, '\n').trim()
  if (!source) return ''
  if (isHtmlBody(source)) return hardenHtml(source)

  const normalizedTitle = String(title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const blocks = []
  let paragraph = []
  let quote = []
  let entries = []
  let fence = null

  const flushParagraph = () => {
    if (paragraph.length) blocks.push(`<p>${inlineToHtml(paragraph.join(' '))}</p>`)
    paragraph = []
  }
  const flushQuote = () => {
    if (quote.length) blocks.push(`<blockquote>${inlineToHtml(quote.join(' '))}</blockquote>`)
    quote = []
  }
  const flushList = () => {
    if (entries.length) blocks.push(renderList(entries))
    entries = []
  }
  const flushAll = () => {
    flushParagraph()
    flushQuote()
    flushList()
  }

  for (const rawLine of source.split('\n')) {
    const line = rawLine.replace(/\s+$/, '')

    if (fence !== null) {
      if (FENCE.test(line)) {
        blocks.push(`<pre><code>${fence.join('\n')}</code></pre>`)
        fence = null
      } else {
        fence.push(escapeHtml(line))
      }
      continue
    }

    if (line.trim() === '') {
      flushAll()
      continue
    }
    if (FENCE.test(line)) {
      flushAll()
      fence = []
      continue
    }

    const heading = HEADING.exec(line.trim())
    if (heading) {
      flushAll()
      const label = heading[2].trim()
      // A model that restates the title as its first heading would put a second h1
      // sized as h2 directly under the page's real h1. Drop it; nothing is lost.
      if (blocks.length === 0 && normalizedTitle && label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === normalizedTitle) continue
      blocks.push(`<h${headingLevel(heading[1])}>${inlineToHtml(label)}</h${headingLevel(heading[1])}>`)
      continue
    }

    if (RULE.test(line)) {
      flushAll()
      blocks.push('<hr />')
      continue
    }

    const quoted = BLOCKQUOTE.exec(line)
    if (quoted) {
      flushParagraph()
      flushList()
      quote.push(quoted[1].trim())
      continue
    }

    const item = LIST_ITEM.exec(line)
    if (item) {
      flushParagraph()
      flushQuote()
      entries.push({
        indent: item[1].replace(/\t/g, '  ').length,
        type: /^\d/.test(item[2]) ? 'ol' : 'ul',
        text: item[3].trim(),
      })
      continue
    }

    // An indented line under a list item is that item's wrapped continuation.
    if (entries.length && /^\s{2,}\S/.test(line)) {
      entries[entries.length - 1].text += ` ${line.trim()}`
      continue
    }

    flushList()
    flushQuote()
    paragraph.push(line.trim())
  }

  // An unterminated fence still holds copy worth publishing.
  if (fence !== null && fence.length) blocks.push(`<pre><code>${fence.join('\n')}</code></pre>`)
  flushAll()
  return blocks.join('')
}

/** Every property slug a body links to, in the order it links them. */
export function propertySlugsIn(body) {
  const found = []
  for (const match of String(body ?? '').matchAll(PROPERTY_HREF)) {
    const slug = String(match[1] || '').replace(/-+$/, '').toLowerCase()
    if (slug && !found.includes(slug)) found.push(slug)
  }
  return found
}

/** Links the article points at that the site does not actually have. */
export function unknownPropertyLinks(body, knownSlugs = []) {
  const known = new Set((knownSlugs || []).map((slug) => String(slug).toLowerCase()))
  return propertySlugsIn(body).filter((slug) => !known.has(slug))
}

/**
 * A property row, reduced to what an article may legitimately say about it. Price,
 * owner contact details and license numbers are excluded on purpose: the brief
 * forbids the model from quoting a rate, and the prompt must not hand it one.
 */
export function propertyForPrompt(row) {
  const slug = text(row?.slug, 120)
  const location = jsonObject(row?.location)
  return {
    slug,
    title: text(row?.title, 120) || slug,
    place: text(location?.name ?? row?.city, 80) || null,
    url: slug ? `/properties/${slug}` : '',
    image_url: text(row?.featured_image_url, 500) || null,
    bedrooms: Number.isFinite(Number(row?.bedrooms)) && Number(row.bedrooms) > 0 ? Number(row.bedrooms) : null,
    max_guests: Number.isFinite(Number(row?.max_guests)) && Number(row.max_guests) > 0 ? Number(row.max_guests) : null,
    is_featured: booleanFlag(row?.is_featured),
  }
}

const normalizePlace = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Which properties an article is allowed to talk about, best matches first: the
 * ones pinned to the topic, then the ones in its destination, then the featured
 * homes. `limit` bounds the prompt, not the truth -- a small model that is handed
 * forty homes links none of them.
 */
export function pickPropertiesForTopic({ topic = {}, rows = [], limit = 8 } = {}) {
  const pinned = jsonList(topic.related_property_ids).map((id) => String(id).trim())
  const byId = new Map(rows.map((row) => [String(row.id ?? ''), row]))
  const destination = normalizePlace(topic.destination)
  const chosen = []
  const seen = new Set()
  const add = (row) => {
    const entry = row && propertyForPrompt(row)
    if (!entry?.slug || seen.has(entry.slug)) return
    seen.add(entry.slug)
    chosen.push(entry)
  }
  for (const id of pinned) add(byId.get(id))
  if (destination) for (const row of rows) if (normalizePlace(jsonObject(row?.location)?.name ?? row?.city) === destination) add(row)
  for (const row of rows) if (booleanFlag(row?.is_featured)) add(row)
  for (const row of rows) add(row)
  return chosen.slice(0, Math.max(1, Math.min(Number(limit) || 8, 20)))
}

/**
 * The cover image for an article. An explicit URL always wins (a human chose it);
 * otherwise the photo belongs to whichever linked property the reader is most
 * likely to book. NULL is a real answer: the page then falls back the way it does
 * for a post with no cover today, and the panel can see that no image was picked.
 */
export function selectCoverImage({ article = {}, properties = [] } = {}) {
  const explicit = text(article.featured_image_url, 500)
  if (explicit) return { url: explicit, alt: text(article.title, 200) || 'Article cover image', source: 'explicit' }
  const bySlug = new Map(properties.map((entry) => [String(entry.slug || '').toLowerCase(), entry]))
  for (const slug of propertySlugsIn(article.body)) {
    const hit = bySlug.get(slug)
    if (hit?.image_url) return { url: hit.image_url, alt: `${hit.title} — a RestNest property`, source: `property:${hit.slug}` }
  }
  const destination = normalizePlace(article.destination)
  if (destination) {
    const local = properties.find((entry) => normalizePlace(entry.place) === destination && entry.image_url)
    if (local) return { url: local.image_url, alt: `${local.title} — a RestNest property`, source: `property:${local.slug}` }
  }
  const first = properties.find((entry) => entry.image_url)
  if (first) return { url: first.image_url, alt: `${first.title} — a RestNest property`, source: `property:${first.slug}` }
  return null
}

/**
 * Where a reported cover may legally point. The runner uploads generated covers
 * through POST /admin/content/covers, which returns a URL on the configured media
 * host -- so a URL on any other host is not an image this Worker stored, and it is
 * refused rather than trusted. An unconfigured media host refuses everything, which
 * is the safe reading: no host to prove against means no acceptance.
 */
export function acceptedCoverUrl(value, mediaBaseUrl = '') {
  const url = safeUrl(value)
  if (!url) return null
  const expected = hostOf(mediaBaseUrl)
  if (!expected || hostOf(url) !== expected) return null
  return url
}

/**
 * The destination-specific art direction for a generated Journal cover, drawn from
 * the brand's photography brief (docs/content-engine/RESTNEST_BRAND_GUIDELINES.md):
 * ground level, natural light with a warm pulled-back grade, the destination's own
 * palette, and the brand neutrals. Gold #C9A14A is retired and must never appear.
 */
const DESTINATION_DIRECTIONS = {
  kelowna: {
    scene: 'an Okanagan setting with vineyard light and lake warmth: benchland, orchard or lake detail',
    light: 'Morning lake light or late-afternoon benchland warmth; avoid the golden-hour postcard.',
    palette: 'muted sage green #8A9B6E and warm vineyard terracotta #A65E3F',
  },
  whistler: {
    scene: 'an alpine setting with snow, old timber and the blue-white of high elevation',
    light: 'Overcast alpine daylight, or the hour before dusk when the snow goes silver.',
    palette: 'muted slate blue #5F7A8C and old timber brown #6B5847',
  },
  'sunshine coast': {
    scene: 'a Sunshine Coast setting with the grey-green inlet, driftwood and Pacific mist',
    light: 'Soft coastal daylight; Pacific mist and muted Pacific Northwest light.',
    palette: 'muted grey-green #6E7F76 and driftwood grey #9A958C',
  },
  default: {
    scene: 'a British Columbia setting that is specific and grounded: the material, the light, the place itself',
    light: 'Natural light with a warm, slightly pulled-back grade.',
    palette: 'muted slate blue-green #5F7A86 and warm stone greige #A99E90',
  },
}

export function buildCoverBrief({ topic = {}, settings = {} } = {}) {
  const destination = text(topic?.destination, 80) || ''
  const direction = DESTINATION_DIRECTIONS[normalizePlace(destination)] ?? DESTINATION_DIRECTIONS.default
  const subject = text(topic?.title, 200) || text(topic?.target_keyword, 200) || destination || 'British Columbia'
  const prompt = [
    `Editorial travel photograph for the RestNest Journal about ${subject}.`,
    `Scene: ${direction.scene}.`,
    'Photographed at ground level, not from a drone; no wide-angle distortion.',
    'If any person appears, only a hand, feet, or a back turned toward the view -- never a posed face.',
    `Light: ${direction.light}`,
    `Grade: warm, slightly pulled-back saturation. No HDR, no heavy contrast filters.`,
    `Palette: warm off-black #1A1814, linen cream #F4EFE6, stone grey #B8AFA5, ${direction.palette}.`,
    'No text, no logos, no watermark, no border.',
  ].join(' ')
  return {
    prompt,
    destination: destination || null,
    negative: 'drone, aerial, wide-angle distortion, posed guests, golden-hour cliche, HDR, over-saturated, stock-photo look, gold #C9A14A, text, watermark, logo',
    size: text(settings.cover_image_size, 20) || '1536x1024',
  }
}

// --- generation payload ----------------------------------------------------

function approvedSources(sources, domains) {
  const usable = []
  const held = []
  for (const source of sources || []) {
    const url = safeUrl(source?.source_url ?? source?.url)
    if (!url) {
      held.push({ title: text(source?.source_title ?? source?.title, 200) || '(untitled)', reason: 'invalid url' })
      continue
    }
    const entry = {
      title: text(source.source_title ?? source.title ?? hostOf(url), 200),
      url,
      publisher: text(source.publisher ?? '', 120) || null,
      claim_summary: text(source.claim_summary ?? source.claimSummary ?? '', 1000) || null,
    }
    if (isApprovedUrl(url, domains)) usable.push(entry)
    else held.push({ ...entry, reason: 'domain not approved' })
  }
  return { usable, held }
}

/**
 * The instructions the runner forwards to Hermes verbatim. Kept in the Worker so
 * the prompt is versioned with the code and covered by tests, instead of being
 * assembled in whichever script happens to run today.
 *
 * Two things in here are load-bearing rather than stylistic.
 *
 * The voice rules are negative on purpose. A small model follows "sound natural" by
 * averaging the travel copy it was trained on, and the copy already on this blog
 * shows what that averages to: across the 37 Published posts (793 paragraphs, 651
 * distinct three-word openings) "This is where" starts 15 of them, "For those who" 10,
 * "In places like" 9 and "There's a quiet" 7, while "seamless" appears 23 times,
 * "whether you" 10, "nestle" 3, "tapestry" 2 and "elevate your stay" once. Naming the
 * openings and the phrases is measurable; asking for warmth is not.
 *
 * `properties` is the second thing. The brief used to forbid property talk
 * outright, because inventing an amenity is worse than an article with no links --
 * but that also produced copy that never mentioned a place a reader could book.
 * The supplied list is the compromise: only these URLs exist, and anything else
 * the body links is caught by `unknownPropertyLinks` in validateDraft.
 */
export function buildGenerationPayload({
  topic,
  settings = {},
  sources = [],
  properties = [],
  promptVersion = PROMPT_VERSION,
  model = DEFAULT_MODEL,
} = {}) {
  const warnings = []
  const domains = jsonList(settings.approved_source_domains)
  const { usable, held } = approvedSources(sources, domains)
  if (held.length > 0) {
    warnings.push(`${held.length} research source(s) were held back because their domain is not approved.`)
  }

  const language = text(settings.default_language, 20) || 'en'
  const wordCount = Math.min(5000, Math.max(300, Number(settings.preferred_word_count) || 1200))
  const brandVoice = text(settings.brand_voice, LIMITS.brandVoice) || 'Restrained, specific, warm, confident, sensory -- the private side of British Columbia.'
  const title = text(topic?.title, LIMITS.title) || text(topic?.target_keyword, LIMITS.title)
  const links = (Array.isArray(properties) ? properties : []).filter((entry) => entry?.url)

  const system = [
    `You are writing a RestNest blog draft in ${language}.`,
    `Platform: RestNest is a private hospitality collection rooted in British Columbia -- a curated collection of exceptional properties, local expertise, and quiet care across Kelowna, Whistler and the Sunshine Coast. Write from inside that world, not about it.`,
    `This is editorial destination content for the RestNest Journal: a destination guide, seasonal itinerary, or local knowledge piece that introduces the private side of the destination. It is not a generic travel blog post.`,
    `Brand voice: ${brandVoice}`,
    `Voice rules: restrained (one precise detail, not stacked adjectives); specific (name the place, the moment, the thing); warm (a person who knows the place); confident (state facts, no hedging); sensory but economical (one or two physical details, then stop).`,
    'Never use exclamation points. Never apologise or over-qualify. Never write about RestNest in the third person.',
    `Target length: about ${wordCount} words.`,
    'Use only the approved research sources supplied for factual claims.',
    'Never invent property details, prices, availability, amenities or guest reviews.',
    'Any figure, date or place that is not in the supplied sources must be left out.',
    'The draft is an input to human review, not a finished publication.',
    'Write like a person who has stayed in these places: contractions, specific detail, short sentences next to long ones.',
    'Address the reader as "you". Name what they would actually do, not how the experience feels in the abstract.',
    'Do not open with "There is", "There are", "There\'s", "In today\'s", "Nestled in" or a definition.',
    'Do not use these phrases: delve, tapestry, seamless, curated escape, elevate your stay, elevate your experience, discover the magic, nestles, nestled, "it is important to note", "whether you\'re", "look no further", "in conclusion", world-class, unparalleled, unforgettable, stunning, breathtaking, boasting, boasts, state-of-the-art, "we are committed to", "we strive to", "our team of dedicated professionals", truly exceptional, one-of-a-kind, and never "luxury" as a stacked adjective before a noun.',
    'Do not start two paragraphs with the same three words, and do not end the article with a summary of the article.',
    'Body structure: 2-4 sentences per paragraph, then a "## " heading every few paragraphs (3-6 words, no punctuation). Use "##" only -- never "#", the page already has the title.',
    'Where the content is a set of steps, options or checks, write a Markdown list instead of a paragraph that lists them.',
    links.length > 0
      ? `Link 2 to 4 of the supplied properties in the prose, as [Exact property name](/properties/slug) using the url field exactly. Never link a property that is not supplied, and never write a /properties/ URL that is not in the list. If the topic description says not to mention properties, follow the topic and link none.`
      : 'No properties were supplied, so do not mention or link any property page.',
    'Only link external pages that appear in approved_sources, as [title](url).',
    'Before returning the draft, apply this test and rewrite if it fails: could a booking platform have written this? Does it sound like a person who knows this place? If not, make it more specific.',
    'Return strict JSON only: {"title":"","excerpt":"","body":"","metaTitle":"","metaDescription":""}.',
    'body is Markdown, and a Markdown line break inside a JSON string must be written as \\n (a backslash and an n), never as a real newline.',
    'Do not wrap the JSON in prose or code fences.',
  ].join(' ')

  const user = JSON.stringify({
    title,
    description: text(topic?.description, 2000),
    target_keyword: topic?.target_keyword ?? null,
    supporting_keywords: jsonList(topic?.supporting_keywords),
    search_intent: topic?.search_intent ?? null,
    destination: topic?.destination ?? null,
    category: topic?.category ?? null,
    image_license: text(settings.image_license, 500) || null,
    approved_sources: usable,
    properties: links.map(({ slug, url, title: name, place }) => ({ slug, url, title: name, place })),
  })

  return {
    model,
    // 0.4 was measured as flat: three drafts in a row opened the same way. High
    // enough to vary the prose, low enough that the JSON contract still holds.
    temperature: 0.65,
    // A fixed 3000 could not hold the top of the range the settings allow: a
    // 5000-word brief is roughly 6,750 tokens of prose before the JSON wrapper, and a
    // cut-off answer is not valid JSON at all. Scaled from the target, floored so a
    // 300-word brief still gets room for the scaffolding, capped where providers do.
    max_tokens: Math.min(8000, Math.max(2000, Math.round(wordCount * 1.9 + 400))),
    prompt_version: promptVersion,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    approvedSources: usable,
    heldSources: held,
    propertyLinks: links.map((entry) => entry.url),
    warnings,
    coverBrief: buildCoverBrief({ topic, settings }),
    idempotency_key: topic?.id ? jobIdempotencyKey(topic.id, promptVersion) : null,
  }
}

/**
 * JSON forbids a raw control character inside a string literal, and a model that
 * writes a Markdown body ignores that about a third of the time: it emits real
 * newline bytes where `\\n` belongs, so the whole answer dies at the first blank
 * line even though every field is there (measured on Hermes, 2026-12-04: three
 * staging attempts at 2441/2455/2494 characters, all rejected as "not valid
 * JSON" for exactly this reason).
 *
 * This repairs that one defect and nothing else. It walks the text with a string
 * scanner, so whitespace *between* tokens stays legal and only characters inside
 * a quoted value are escaped. Loose JSON (trailing commas, single quotes) is
 * still invalid input, because accepting it would mean guessing at content.
 */
export function escapeControlCharsInStrings(value) {
  let out = ''
  let inString = false
  let escaped = false
  for (const char of value) {
    if (!inString) {
      if (char === '"') inString = true
      out += char
      continue
    }
    if (escaped) {
      escaped = false
      out += char
      continue
    }
    if (char === '\\') {
      escaped = true
      out += char
      continue
    }
    if (char === '"') {
      inString = false
      out += char
      continue
    }
    const code = char.charCodeAt(0)
    if (code < 0x20) {
      out += code === 0x0a ? '\\n' : code === 0x0d ? '\\r' : code === 0x09 ? '\\t' : `\\u${code.toString(16).padStart(4, '0')}`
      continue
    }
    out += char
  }
  return out
}

/** Strict first, then the control-character repair; null when neither parses. */
function readJsonObject(candidate) {
  try {
    const parsed = JSON.parse(candidate)
    return { parsed, repaired: false }
  } catch {
    // fall through to the repair
  }
  const repaired = escapeControlCharsInStrings(candidate)
  if (repaired === candidate) return null
  try {
    return { parsed: JSON.parse(repaired), repaired: true }
  } catch {
    return null
  }
}

/**
 * Pull a draft out of whatever the model returned. Hermes answers in the OpenAI
 * shape, and agents wrap JSON in prose or fences, so extraction is tolerant --
 * but the *result* is not: a draft that is not an object with a title and a body
 * is a failure, and the caller must record it as one rather than store prose.
 */
export function parseDraft(rawContent) {
  if (typeof rawContent !== 'string' || rawContent.trim() === '') {
    return { ok: false, error: 'provider returned no content' }
  }
  const cleaned = rawContent.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const candidates = [cleaned]
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1))

  for (const candidate of candidates) {
    const read = readJsonObject(candidate)
    if (!read) continue
    const { parsed, repaired } = read
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
    const title = text(parsed.title, LIMITS.title)
    const body = typeof parsed.body === 'string' ? parsed.body.trim() : ''
    if (!title || !body) return { ok: false, error: 'provider JSON lacked a title or body' }
    return {
      ok: true,
      repaired,
      draft: {
        title,
        excerpt: text(parsed.excerpt, LIMITS.excerpt),
        body: body.slice(0, LIMITS.body),
        meta_title: text(parsed.metaTitle ?? parsed.meta_title ?? title, LIMITS.metaTitle),
        meta_description: text(parsed.metaDescription ?? parsed.meta_description ?? parsed.excerpt ?? '', LIMITS.metaDescription),
      },
    }
  }
  return { ok: false, error: 'provider output was not valid JSON' }
}

function wordCount(body) {
  return (String(body).match(/\S+/g) || []).length
}

/**
 * The brand's banned/default-move phrases (Blanc Page tone of voice). Validation
 * surfaces them as warnings rather than hard failures: the reviewer can overrule a
 * borderline use, and a small model that already spent the topic's attempts should
 * not lose the draft over one adjective. The prompt forbids them; the report makes
 * any that still slipped through visible before the human approves.
 */
export const BRAND_BANNED_PHRASES = [
  'world-class', 'unparalleled', 'unforgettable', 'stunning', 'breathtaking',
  'nestled', 'nestles', 'boasting', 'boasts', 'state-of-the-art',
  'we are committed to', 'we strive to', 'our team of dedicated professionals',
  'truly exceptional', 'one-of-a-kind', 'elevate your experience', 'elevate your stay',
  'discover the magic', 'curated escape', 'seamless', 'tapestry', 'delve',
  'it is important to note', "whether you're", 'look no further', 'in conclusion',
]

/**
 * The validation pass between DRAFT and READY_FOR_REVIEW. These are checks that
 * can be answered from the row itself; nothing here pretends to judge prose.
 *
 * `properties` is the list handed to the model. A body that links a /properties/
 * page outside that list is refused here rather than at publish time, because a
 * dead link on a published post is the failure a reader actually meets.
 */
export function validateDraft({ draft, settings = {}, sources = [], language = 'en', properties = [] } = {}) {
  const checks = []
  const warnings = []
  const push = (name, passed, detail) => {
    checks.push({ name, passed, detail: detail ?? null })
    if (!passed) warnings.push(`${name}: ${detail}`)
  }

  const title = text(draft?.title, LIMITS.title)
  const body = typeof draft?.body === 'string' ? draft.body : ''
  const target = Math.min(5000, Math.max(300, Number(settings.preferred_word_count) || 1200))

  push('title_present', title.length >= 8, `title was ${title.length} characters`)
  push('body_present', wordCount(body) >= 50, `body held ${wordCount(body)} words, minimum is 50`)
  push(
    'body_length_within_tolerance',
    wordCount(body) >= Math.floor(target * 0.5) && wordCount(body) <= Math.ceil(target * 2),
    `body is ${wordCount(body)} words against a ${target}-word brief`,
  )
  push('excerpt_within_limit', text(draft?.excerpt, LIMITS.excerpt).length <= LIMITS.excerpt, 'excerpt too long')
  push('meta_title_within_limit', title.length <= LIMITS.metaTitle || text(draft?.meta_title, LIMITS.metaTitle).length <= LIMITS.metaTitle, 'meta title too long')

  // Readability, not taste: a body with no headings renders as one unbroken column,
  // which is the complaint the page actually gets. Two headings for a long article,
  // one for a short one, is the floor the brief asks for.
  const headings = (body.match(/^\s{0,3}##\s+\S/gm) || []).length
  const needed = wordCount(body) >= 400 ? 2 : 1
  push('structure_present', headings >= needed, `${headings} "## " heading(s), ${needed} needed for a ${wordCount(body)}-word body`)

  const knownSlugs = (Array.isArray(properties) ? properties : []).map((entry) => String(entry?.slug || '').toLowerCase()).filter(Boolean)
  if (knownSlugs.length > 0) {
    const invented = unknownPropertyLinks(body, knownSlugs)
    push('internal_links_known', invented.length === 0, invented.length ? `links property pages that do not exist: ${invented.slice(0, 3).join(', ')}` : undefined)
    if (propertySlugsIn(body).length === 0) {
      warnings.push('The draft links no RestNest property, so a convinced reader has nowhere to book.')
    }
  }

  const approved = jsonList(settings.approved_source_domains)
  const links = [...body.matchAll(/https?:\/\/[^\s)"']+/g)].map((match) => match[0])
  // An absolute link to our own property page is an internal link that a model
  // spelled out in full; the domain allowlist is about *outside* sources.
  const external = links.filter((url) => !IS_PROPERTY_URL.test(url))
  const strays = [...new Set(external.filter((url) => !isApprovedUrl(url, approved)))]
  if (approved.length === 0) {
    if (external.length > 0) {
      push('external_links_approved', false, `${external.length} link(s) with no approved domain list to check against`)
    } else {
      warnings.push('No approved source domains are configured, so the draft carries no citable sources.')
    }
  } else {
    push('external_links_approved', strays.length === 0, strays.length ? `unapproved: ${strays.slice(0, 3).join(', ')}` : undefined)
  }

  // Numbers are the claims an agent is most likely to invent, and they are the
  // ones a reader acts on: prices, dates, counts.
  const figures = [...body.matchAll(/\$\s?\d[\d,]*(?:\.\d+)?|\b\d+\s?(?:%|km|minutes?|nights?)\b/gi)].map((m) => m[0])
  if (figures.length > 0) {
    warnings.push(`${figures.length} numeric claim(s) need owner or operations confirmation: ${figures.slice(0, 3).join(', ')}`)
  }
  if (/\bTODO\b|\bplaceholder\b|lorem ipsum/i.test(body)) {
    push('no_placeholder_markers', false, 'body still contains TODO/placeholder text')
  }
  if (language && !/^[a-z-]+$/i.test(language)) {
    warnings.push(`unexpected language value "${language}"`)
  }

  // Brand voice, measured rather than argued: the phrases the strategy bans and the
  // punctuation it forbids, counted on the text a reviewer is about to read.
  const lowerBody = body.toLowerCase()
  const banned = BRAND_BANNED_PHRASES.filter((phrase) => lowerBody.includes(phrase))
  if (banned.length > 0) {
    warnings.push(`brand voice: ${banned.length} banned phrase(s) need a rewrite: ${banned.slice(0, 3).join(', ')}`)
  }
  const exclaims = (body.match(/!/g) || []).length
  if (exclaims > 0) {
    warnings.push(`brand voice: ${exclaims} exclamation mark(s) -- RestNest copy never exclaims`)
  }

  const passed = checks.every((check) => check.passed)
  return { passed, checks, warnings, report: { passed, checks, warnings, prompt_version: PROMPT_VERSION, validated_at: null } }
}

/** GENERATING -> DRAFT -> VALIDATING -> READY_FOR_REVIEW (or FAILED_VALIDATION). */
export function automationPathAfterDraft(validationPassed) {
  return validationPassed
    ? ['DRAFT', 'VALIDATING', 'READY_FOR_REVIEW']
    : ['DRAFT', 'VALIDATING', 'FAILED_VALIDATION']
}

// --- transitions -----------------------------------------------------------

/**
 * Decide the whole effect of an action without touching the database, so the
 * ADR-004 matrix is testable in isolation. Returns the new status, the columns
 * to write, and the review row to insert (reviews are append-only).
 */
export function planTransition({ action, article, reviewerId, comments = '', title = '', body = '', scheduledAt = '', now, blogPostId = null } = {}) {
  if (!ACTIONS.includes(action)) throw new ContentTransitionError(`Unsupported action: ${action}`)
  const actor = actorForAction(action)
  const from = article?.status
  if (!CONTENT_STATES.includes(from)) throw new ContentTransitionError(`Unknown article status "${from}"`)
  const hasApproval = Boolean(article.approved_by && article.approved_at)
  const updates = { updated_at: now }

  if (action === 'submit') {
    if (from !== 'DRAFT' && from !== 'VALIDATING') {
      throw new ContentTransitionError('Only DRAFT or VALIDATING articles can be submitted for review')
    }
    if (from === 'DRAFT') {
      assertTransition('DRAFT', 'VALIDATING', actor)
      assertTransition('VALIDATING', 'READY_FOR_REVIEW', actor)
      return { to: 'READY_FOR_REVIEW', updates, review: null, actor }
    }
    assertTransition('VALIDATING', 'READY_FOR_REVIEW', actor)
    return { to: 'READY_FOR_REVIEW', updates, review: null, actor }
  }

  if (action === 'request_revision') {
    assertTransition(from, 'REVISION_REQUESTED', 'human', { reviewerId })
    return {
      to: 'REVISION_REQUESTED',
      updates,
      review: { status: 'revision_requested', comments: text(comments, 4000) || null, reviewerId },
      actor,
    }
  }

  if (action === 'reject') {
    assertTransition(from, 'REJECTED', 'human', { reviewerId })
    return {
      to: 'REJECTED',
      updates,
      review: { status: 'rejected', comments: text(comments, 4000) || null, reviewerId },
      actor,
    }
  }

  if (action === 'revise') {
    assertTransition(from, 'DRAFT', 'human', { reviewerId })
    const nextTitle = text(title, LIMITS.title) || article.title
    const nextBody = typeof body === 'string' && body.trim() !== '' ? body.slice(0, LIMITS.body) : article.body
    return {
      to: 'DRAFT',
      updates: { ...updates, title: nextTitle, body: nextBody },
      revision: {
        title: nextTitle,
        body: nextBody,
        editor_id: reviewerId,
        change_summary: text(comments, 500) || 'Human revision',
      },
      review: null,
      actor,
    }
  }

  if (action === 'approve') {
    if (!reviewerId) throw new ContentTransitionError('approval needs an authenticated reviewer')
    assertTransition(from, 'APPROVED', 'human', { reviewerId })
    return {
      to: 'APPROVED',
      updates: { ...updates, approved_by: reviewerId, approved_at: now },
      review: { status: 'approved', comments: text(comments, 4000) || null, reviewerId },
      actor,
      // ADR-004: the blog post row is created by the human act of approving, so
      // publishing later has something to flip without automation ever writing
      // a live post on its own.
      ensureBlogPost: !article.blog_post_id && !blogPostId,
    }
  }

  if (action === 'schedule') {
    assertTransition(from, 'SCHEDULED', actor, { hasApproval })
    const parsed = scheduledAt && !Number.isNaN(Date.parse(scheduledAt)) ? new Date(scheduledAt).toISOString() : now
    return { to: 'SCHEDULED', updates: { ...updates, scheduled_at: parsed }, review: null, actor }
  }

  // publish
  if (!hasApproval) throw new ContentTransitionError('Article has no human approval')
  if (!article.blog_post_id && !blogPostId) {
    throw new ContentTransitionError('Article is not linked to a blog_posts row')
  }
  assertTransition(publishTargetStatus(from), 'PUBLISHED', 'human', { hasApproval })
  return {
    to: 'PUBLISHED',
    updates: { ...updates, published_at: now },
    review: null,
    actor: 'human',
    blogPostId: article.blog_post_id || blogPostId,
    viaSchedule: from === 'APPROVED',
  }
}

/**
 * Publishing needs an approved article and a blog_posts row to flip. APPROVED
 * hops through SCHEDULED because that is the only path the state machine allows,
 * and the hop is recorded in the same update.
 */
export function publishTargetStatus(from) {
  return from === 'APPROVED' ? 'SCHEDULED' : from
}

// --- runner authentication -------------------------------------------------

/**
 * Length-checked constant-time comparison over UTF-8 bytes. Workers have no
 * crypto.timingSafeEqual, and `===` on a secret leaks its common prefix through
 * timing. A missing expected token never matches: an unset HUDS_RUNNER_TOKEN
 * must not turn the runner endpoints into an open write path.
 */
export async function tokenMatches(candidate, expected) {
  if (typeof candidate !== 'string' || candidate === '') return false
  if (typeof expected !== 'string' || expected === '') return false
  const encoder = new TextEncoder()
  const a = encoder.encode(candidate)
  const b = encoder.encode(expected)
  if (a.length !== b.length) return false
  let diff = 0
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index]
  return diff === 0
}

export function bearerToken(headerValue) {
  if (typeof headerValue !== 'string') return ''
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim())
  return match ? match[1].trim() : ''
}
