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

export const PROMPT_VERSION = '2026-12-04.2'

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
    cost_limit: Number(row.cost_limit ?? 0),
    default_language: row.default_language || 'en',
    brand_voice: row.brand_voice ?? null,
    approved_source_domains: jsonList(row.approved_source_domains),
    image_license: row.image_license ?? null,
    updated_at: row.updated_at ?? null,
    updated_by: row.updated_by ?? null,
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

export function oldestQueuedJob() {
  return {
    sql: `SELECT "id" FROM "content_generation_jobs"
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
 */
export function claimJobQuery(id, now, maxAttempts = 3) {
  return {
    sql: `UPDATE "content_generation_jobs"
             SET "status" = 'running', "claimed_at" = ?, "started_at" = COALESCE("started_at", ?),
                 "attempt_count" = "attempt_count" + 1, "updated_at" = ?
           WHERE "id" = ? AND "status" = 'queued' AND "attempt_count" < ?`,
    params: [now, now, now, id, maxAttempts],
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

export function isStale(claimedAtIso, nowMs, seconds = STALE_JOB_SECONDS) {
  if (!claimedAtIso) return false
  const claimed = Date.parse(claimedAtIso)
  if (!Number.isFinite(claimed)) return true
  return nowMs - claimed > seconds * 1000
}

export function jobIdempotencyKey(topicId, promptVersion = PROMPT_VERSION) {
  return `generate-${topicId}-${promptVersion}`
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
 */
export function buildGenerationPayload({ topic, settings = {}, sources = [], promptVersion = PROMPT_VERSION, model = DEFAULT_MODEL } = {}) {
  const warnings = []
  const domains = jsonList(settings.approved_source_domains)
  const { usable, held } = approvedSources(sources, domains)
  if (held.length > 0) {
    warnings.push(`${held.length} research source(s) were held back because their domain is not approved.`)
  }

  const language = text(settings.default_language, 20) || 'en'
  const wordCount = Math.min(5000, Math.max(300, Number(settings.preferred_word_count) || 1200))
  const brandVoice = text(settings.brand_voice, LIMITS.brandVoice) || 'Warm, precise, locally informed.'
  const title = text(topic?.title, LIMITS.title) || text(topic?.target_keyword, LIMITS.title)

  const system = [
    `You are writing a RestNest blog draft in ${language}.`,
    `Brand voice: ${brandVoice}`,
    `Target length: about ${wordCount} words.`,
    'Use only the approved research sources supplied for factual claims.',
    'Never invent property details, prices, availability, amenities or guest reviews.',
    'Any figure, date or place that is not in the supplied sources must be left out.',
    'The draft is an input to human review, not a finished publication.',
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
  })

  return {
    model,
    temperature: 0.4,
    max_tokens: 3000,
    prompt_version: promptVersion,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    approvedSources: usable,
    heldSources: held,
    warnings,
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
 * The validation pass between DRAFT and READY_FOR_REVIEW. These are checks that
 * can be answered from the row itself; nothing here pretends to judge prose.
 */
export function validateDraft({ draft, settings = {}, sources = [], language = 'en' } = {}) {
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

  const approved = jsonList(settings.approved_source_domains)
  const links = [...body.matchAll(/https?:\/\/[^\s)"']+/g)].map((match) => match[0])
  const strays = [...new Set(links.filter((url) => !isApprovedUrl(url, approved)))]
  if (approved.length === 0) {
    if (links.length > 0) {
      push('external_links_approved', false, `${links.length} link(s) with no approved domain list to check against`)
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
