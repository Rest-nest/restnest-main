/**
 * Types for content-automation.mjs, the pure rules module behind /admin/content/*.
 *
 * The module stays plain JavaScript so scripts/content-automation.test.mjs can
 * import and run it under `node --test` with no build step. Without this file,
 * TypeScript infers its option objects from whichever properties happen to carry
 * defaults in the destructuring pattern -- so `sources: []` arrived as `never[]`,
 * `parseDraft()` lost its ok/draft discrimination, and the required keys of
 * `planTransition()` were invisible to the compiler. Declaring the contract at
 * the boundary keeps the rules testable and the handlers checked.
 *
 * content-automation.test.mjs asserts every name exported here exists on the
 * real module, so the two files cannot drift silently.
 */

export type ContentState =
  | 'IDEA'
  | 'PLANNED'
  | 'RESEARCHING'
  | 'GENERATING'
  | 'DRAFT'
  | 'VALIDATING'
  | 'FAILED_VALIDATION'
  | 'READY_FOR_REVIEW'
  | 'REVISION_REQUESTED'
  | 'REJECTED'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'ARCHIVED'

export type ContentActor = 'automation' | 'human'

export type SqlParam = string | number | null
export interface SqlQuery {
  sql: string
  params: SqlParam[]
}

export interface TransitionContext {
  reviewerId?: string | null
  hasApproval?: boolean
}

/** D1 has no row types; every shaper below takes whatever the driver returned. */
export type RawRow = Record<string, any>

export interface SettingsRow {
  id: string
  weekly_target: number
  /** Always true: ADR-004 is not a switch, and the column CHECK says so too. */
  approval_required: true
  preferred_categories: string[]
  target_destinations: string[]
  preferred_word_count: number
  generation_enabled: boolean
  /** The brand gate (ADR-004 amendment): auto-approve at job completion. Production only. */
  auto_publish_enabled: boolean
  cost_limit: number
  default_language: string
  brand_voice: string | null
  approved_source_domains: string[]
  image_license: string | null
  updated_at: string | null
  updated_by: string | null
}

export interface TopicRow {
  id: string
  title: string
  description: string
  target_keyword: string | null
  supporting_keywords: string[]
  search_intent: string | null
  destination: string | null
  status: string
  planned_date: string | null
  opportunity_score: number | string | null
  created_at: string
  updated_at: string
}

export interface ArticleRow {
  id: string
  topic_id: string | null
  title: string
  slug: string
  excerpt: string
  status: string
  source_type: string
  /** True when the brand gate approved this article; a human approval leaves it false. */
  auto_approved: boolean
  language: string
  category: string | null
  target_keyword: string | null
  supporting_keywords: string[]
  meta_title: string | null
  meta_description: string | null
  blog_post_id: string | null
  approved_by: string | null
  approved_at: string | null
  published_at: string | null
  scheduled_at: string | null
  image_license: string | null
  validation_report: Record<string, any>
  created_at: string
  updated_at: string
  content_generation_jobs: Array<Record<string, any>> | null
  content_topics: { title: string; target_keyword: string | null } | null
  content_reviews: Array<Record<string, any>> | null
}

export interface JobRow {
  id: string
  topic_id: string | null
  article_id: string | null
  status: 'queued' | 'running' | 'success' | 'failed'
  provider: string
  model: string | null
  prompt_version: string
  attempt_count: number
  token_usage: number
  estimated_cost: number
  last_error: string | null
  claimed_at: string | null
  started_at: string | null
  completed_at: string | null
  created_at: string
  topic_title: string | null
}

export interface GeneratedDraft {
  title: string
  excerpt: string
  body: string
  meta_title: string
  meta_description: string
}

export interface PayloadSource {
  title: string
  url: string
  publisher: string | null
  claim_summary: string | null
}

export interface GenerationPayload {
  model: string
  temperature: number
  max_tokens: number
  prompt_version: string
  messages: Array<{ role: 'system' | 'user'; content: string }>
  approvedSources: PayloadSource[]
  heldSources: Array<PayloadSource & { reason: string }>
  /** The property pages this brief allows, mirrored into the runner contract. */
  propertyLinks: string[]
  warnings: string[]
  /** Brand art direction for an optional generated cover; the runner never invents it. */
  coverBrief: CoverBrief
  idempotency_key: string | null
}

export interface ValidationCheck {
  name: string
  passed: boolean
  detail: string | null
}

export interface ValidationResult {
  passed: boolean
  checks: ValidationCheck[]
  warnings: string[]
  report: {
    passed: boolean
    checks: ValidationCheck[]
    warnings: string[]
    prompt_version: string
    validated_at: string | null
  }
}

export interface ReviewPlan {
  status: 'approved' | 'rejected' | 'revision_requested'
  comments: string | null
  reviewerId: string | null
}

export interface TransitionPlan {
  to: ContentState
  updates: Record<string, unknown>
  review: ReviewPlan | null
  actor: ContentActor
  revision?: {
    title: string
    body: string
    editor_id: string | null
    change_summary: string
  }
  /** Approving an article with no linked blog_posts row asks for one to be made. */
  ensureBlogPost?: boolean
  blogPostId?: string | null
  /** True when APPROVED hopped through SCHEDULED to reach PUBLISHED. */
  viaSchedule?: boolean
}

export interface TransitionInput {
  action: string
  article: RawRow | null
  reviewerId?: string | null
  comments?: string
  title?: string
  body?: string
  scheduledAt?: string
  now: string
  blogPostId?: string | null
}

export type DraftParseResult =
  | { ok: true; draft: GeneratedDraft; repaired: boolean }
  | { ok: false; error: string }

export const PROMPT_VERSION: string
export const DEFAULT_PROVIDER: string
export const DEFAULT_MODEL: string
export const STALE_JOB_SECONDS: number

export const LIMITS: {
  title: number
  slug: number
  excerpt: number
  metaTitle: number
  metaDescription: number
  body: number
  brandVoice: number
  sources: number
  keywords: number
  errorText: number
}

export const CONTENT_STATES: readonly string[]
export const HUMAN_ACTIONS: readonly string[]
export const AUTOMATION_ACTIONS: readonly string[]
export const ACTIONS: readonly string[]

export class ContentTransitionError extends Error {
  constructor(message: string)
  name: string
}

/** The actor comes from the action, never from the request body. */
export function actorForAction(action: string): ContentActor
export function requiresHumanApproval(to: string): boolean
export function canTransition(
  from: string,
  to: string,
  actor: ContentActor,
  context?: TransitionContext,
): boolean
export function assertTransition(
  from: string,
  to: string,
  actor: ContentActor,
  context?: TransitionContext,
): void

export function text(value: unknown, max?: number): string
export function jsonList(value: unknown): string[]
export function jsonObject(value: unknown): Record<string, any>
export function toJsonText(value: unknown): string
export function booleanFlag(value: unknown): boolean

export function slugify(value: unknown): string
export function uniqueSlug(base: string, salt?: string): string

export function hostOf(url: string): string
export function normalizeDomain(value: unknown): string
export function isApprovedUrl(url: unknown, domains?: readonly string[]): boolean
export function safeUrl(value: unknown): string | null

export function settingsRow(row: RawRow | null | undefined): SettingsRow | null

/** The one warning class the auto-publish gate tolerates (configuration status, not a defect). */
export const AUTO_PUBLISH_CONFIG_WARNING_PREFIX: string
export function blockingWarnings(warnings?: unknown): string[]
export function autoApproveDecision(options: {
  passed?: boolean
  warnings?: unknown
  autoPublishEnabled?: boolean
  production?: boolean
}): boolean
export function topicIngestValues(options?: {
  topic?: Record<string, any>
  existingKeys?: Set<string>
  knownPropertyIds?: Set<string>
}):
  | { ok: true; key: string; values: Record<string, any> }
  | { ok: false; error: string; key?: string; destination?: string; propertyId?: string }

export function topicRow(row: RawRow | null | undefined): TopicRow | null
export function articleRow(row: RawRow | null | undefined): ArticleRow | null
export function jobRow(row: RawRow | null | undefined): JobRow | null

/** The head of the queue, with the attempt count the caller needs to tell a lost claim from an exhausted row. */
export function oldestQueuedJob(): SqlQuery
/** Counts nothing -- a successful claim with no attempt spent. The guard against a capped row stays. */
export function claimJobQuery(id: string, now: string, maxAttempts?: number): SqlQuery
/** Read before reapStaleJobsQuery: the poll is ~4,100 writes a day against an account-wide D1 write quota. */
export function hasStaleJobQuery(olderThanIso: string): SqlQuery
export function reapStaleJobsQuery(now: string, olderThanIso: string, seconds?: number): SqlQuery
/** Retire a `queued` row that can never be claimed again, so it stops head-of-line starving the queue. */
export function terminaliseExhaustedJobQuery(id: string, now: string, maxAttempts?: number): SqlQuery
/** The only place an attempt is counted. Guarded on status='running' so a late report cannot resurrect a reaped row. */
export function reportOutcomeJobQuery(id: string, now: string, errorText: string, nextStatus: string): SqlQuery
/** The idle poll's `queued` figure: rows a claim can still take. */
export function claimableQueuedCountQuery(maxAttempts?: number): SqlQuery
export function isStale(claimedAtIso: string | null | undefined, nowMs: number, seconds?: number): boolean
export function jobIdempotencyKey(topicId: string, promptVersion?: string): string

export const PUBLICATION_MAX_ATTEMPTS: number
export interface PublicationJobRow {
  id: string
  article_id: string | null
  scheduled_at: string | null
  status: 'queued' | 'running' | 'success' | 'failed'
  attempts: number
  published_at: string | null
  last_error: string | null
  claimed_at: string | null
  created_at: string
  updated_at: string | null
  slug: string | null
  title: string | null
}
export function publicationJobRow(row: RawRow | null | undefined): PublicationJobRow | null
export function oldestQueuedPublicationJob(): SqlQuery
export function claimPublicationJobQuery(id: string, now: string, maxAttempts?: number): SqlQuery
export function hasStalePublicationJobQuery(olderThanIso: string): SqlQuery
export function reapStalePublicationJobsQuery(now: string, olderThanIso: string): SqlQuery
export function reportPublicationOutcomeQuery(id: string, now: string, errorText: string | null, nextStatus: string): SqlQuery
export function publicationQueuedCountQuery(maxAttempts?: number): SqlQuery

export function weeklyPlan(input: {
  weeklyTarget?: number
  generatedThisWeek?: number
  eligibleTopics?: number
}): { toQueue: number; skipped: string | null }

/**
 * A property reduced to what an article may say about it. `location` and
 * `related_property_ids` arrive from D1 as JSON TEXT, so both readers accept the
 * stored shape as well as a parsed one.
 */
export interface PromptProperty {
  slug: string
  title: string
  place: string | null
  url: string
  image_url: string | null
  bedrooms: number | null
  max_guests: number | null
  is_featured: boolean
}

export interface CoverImage {
  url: string
  alt: string
  source: string
}

/** The brand art direction for a generated Journal cover, built Worker-side. */
export interface CoverBrief {
  prompt: string
  destination: string | null
  negative: string
  size: string
}

/**
 * The brand's banned/default-move phrases (Blanc Page tone of voice). The prompt
 * forbids them; validateDraft reports any that still slipped through.
 */
export const BRAND_BANNED_PHRASES: readonly string[]

/**
 * Markdown -> the HTML shape blog_posts.content has always held. An already-HTML
 * body is returned untouched, which is what keeps the twenty hand-written posts
 * byte-identical when a human re-saves one.
 */
export function markdownToHtml(body: unknown, options?: { title?: string }): string
export function isHtmlBody(value: unknown): boolean
/** Strip script/iframe/handler markup from a body that was authored as HTML. */
export function hardenHtml(value: unknown): string
export function escapeHtml(value: unknown): string
/** The only hrefs a published article may carry: http(s), mailto, /path, #anchor. */
export function contentHref(value: unknown): string
export function propertySlugsIn(body: unknown): string[]
export function unknownPropertyLinks(body: unknown, knownSlugs?: readonly string[]): string[]
export function propertyForPrompt(row: RawRow | null | undefined): PromptProperty
export function pickPropertiesForTopic(input: {
  topic?: RawRow | null
  rows?: readonly Array<Record<string, any>>
  limit?: number
}): PromptProperty[]
export function selectCoverImage(input: {
  article?: { featured_image_url?: unknown; title?: unknown; destination?: unknown; body?: unknown }
  properties?: readonly PromptProperty[]
}): CoverImage | null

/** A runner-reported cover is accepted only when its URL is on the media host. */
export function acceptedCoverUrl(value: unknown, mediaBaseUrl?: unknown): string | null
export function buildCoverBrief(input?: {
  topic?: TopicRow | RawRow | null
  settings?: SettingsRow | RawRow | null
}): CoverBrief

export function buildGenerationPayload(input?: {
  topic?: TopicRow | RawRow | null
  settings?: SettingsRow | RawRow | null
  sources?: readonly Array<Record<string, any>>
  properties?: readonly PromptProperty[]
  promptVersion?: string
  model?: string
}): GenerationPayload

export function parseDraft(rawContent: unknown): DraftParseResult

/**
 * Escape control characters that appear inside JSON string literals, leaving the
 * whitespace between tokens alone. parseDraft uses it as its second attempt; it
 * is exported so the boundary stays visible to the tests.
 */
export function escapeControlCharsInStrings(value: string): string

export function validateDraft(input?: {
  draft?: GeneratedDraft | RawRow | null
  settings?: SettingsRow | RawRow | null
  sources?: readonly Array<Record<string, any>>
  language?: string
  properties?: readonly PromptProperty[]
}): ValidationResult

export function automationPathAfterDraft(validationPassed: boolean): string[]

/** Decide the full effect of an action without touching the database. */
export function planTransition(input: TransitionInput): TransitionPlan
export function publishTargetStatus(from: string): ContentState

export function tokenMatches(candidate: unknown, expected: unknown): Promise<boolean>
export function bearerToken(headerValue: string | null | undefined): string
