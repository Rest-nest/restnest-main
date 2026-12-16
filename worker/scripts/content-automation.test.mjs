import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import * as automation from '../src/content-automation.mjs'
import {
  PROMPT_VERSION,
  acceptedCoverUrl,
  actorForAction,
  articleRow,
  autoApproveDecision,
  AUTO_PUBLISH_CONFIG_WARNING_PREFIX,
  blockingWarnings,
  booleanFlag,
  BRAND_BANNED_PHRASES,
  buildCoverBrief,
  buildGenerationPayload,
  canTransition,
  claimJobQuery,
  claimableQueuedCountQuery,
  escapeControlCharsInStrings,
  hasStaleJobQuery,
  isApprovedUrl,
  isStale,
  jobRow,
  jsonList,
  jsonObject,
  oldestQueuedJob,
  parseDraft,
  planTransition,
  publishTargetStatus,
  reapStaleJobsQuery,
  reportOutcomeJobQuery,
  settingsRow,
  slugify,
  terminaliseExhaustedJobQuery,
  topicIngestValues,
  topicRow,
  tokenMatches,
  bearerToken,
  uniqueSlug,
  validateDraft,
  weeklyPlan,
  toJsonText,
} from '../src/content-automation.mjs'

const MIGRATION = readFileSync(new URL('../migrations/0008_content_automation.sql', import.meta.url), 'utf8')
const REQUEUE_MIGRATION = readFileSync(new URL('../migrations/0009_content_job_requeue.sql', import.meta.url), 'utf8')
const NOW = '2026-12-04T12:00:00.000Z'

function db() {
  const database = new DatabaseSync(':memory:')
  database.exec(MIGRATION)
  database.exec(REQUEUE_MIGRATION)
  return database
}

function run(database, { sql, params }) {
  return database.prepare(sql).run(...params)
}

function topic(database, overrides = {}) {
  const row = {
    id: 'topic-1',
    title: 'Where to stay in Kelowna for lake views',
    description: 'A guide to lakefront properties.',
    target_keyword: 'kelowna lakefront rental',
    supporting_keywords: toJsonText(['kelowna', 'lakefront']),
    search_intent: 'commercial',
    destination: 'Kelowna',
    status: 'IDEA',
    ...overrides,
  }
  database.prepare(
    `INSERT INTO content_topics (id, title, description, target_keyword, supporting_keywords, search_intent,
      destination, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(row.id, row.title, row.description, row.target_keyword, row.supporting_keywords, row.search_intent,
    row.destination, row.status, NOW, NOW)
  return row
}

function queued(database, id = 'job-1', overrides = {}) {
  database.prepare(
    `INSERT INTO content_generation_jobs (id, topic_id, status, provider, model, prompt_version, attempt_count,
      idempotency_key, created_at, updated_at)
     VALUES (?, ?, 'queued', 'hudsai', 'hermes-agent', ?, 0, ?, ?, ?)`,
  ).run(id, overrides.topic_id ?? 'topic-1', PROMPT_VERSION, overrides.key ?? `key-${id}`,
    overrides.created_at ?? NOW, NOW)
  return id
}

// --- the editorial rules ---------------------------------------------------

test('automation has no path to APPROVED or to publishing an unapproved article', () => {
  assert.equal(canTransition('READY_FOR_REVIEW', 'APPROVED', 'automation', { reviewerId: 'u1' }), false)
  assert.equal(canTransition('DRAFT', 'READY_FOR_REVIEW', 'automation'), false, 'drafts need the validation hop')
  assert.equal(canTransition('DRAFT', 'VALIDATING', 'automation'), true)
  assert.equal(canTransition('SCHEDULED', 'PUBLISHED', 'automation', { hasApproval: true }), true,
    'publishing an already-approved, scheduled article is allowed')
  assert.equal(canTransition('SCHEDULED', 'PUBLISHED', 'human', { hasApproval: false }), false)
  assert.equal(canTransition('READY_FOR_REVIEW', 'APPROVED', 'human', { reviewerId: null }), false)
  assert.equal(canTransition('READY_FOR_REVIEW', 'APPROVED', 'human', { reviewerId: 'u1' }), true)
})

test('the actor is derived from the action, never from the request body', () => {
  assert.equal(actorForAction('approve'), 'human')
  assert.equal(actorForAction('publish'), 'human')
  assert.equal(actorForAction('submit'), 'automation')
  assert.equal(actorForAction('schedule'), 'automation')
})

test('planTransition records the approval and the review row for a human approve', () => {
  const plan = planTransition({
    action: 'approve',
    article: { status: 'READY_FOR_REVIEW', approved_by: null, approved_at: null, blog_post_id: 'blog-1', title: 'T', body: 'B' },
    reviewerId: 'admin-1',
    comments: 'Looks right',
    now: NOW,
  })
  assert.equal(plan.to, 'APPROVED')
  assert.equal(plan.updates.approved_by, 'admin-1')
  assert.equal(plan.updates.approved_at, NOW)
  assert.deepEqual(plan.review, { status: 'approved', comments: 'Looks right', reviewerId: 'admin-1' })
  assert.equal(plan.ensureBlogPost, false)
})

test('approving an article with no blog row asks for one to be created', () => {
  const plan = planTransition({
    action: 'approve',
    article: { status: 'READY_FOR_REVIEW', blog_post_id: null, title: 'T', body: 'B' },
    reviewerId: 'admin-1',
    now: NOW,
  })
  assert.equal(plan.ensureBlogPost, true)
})

test('publish refuses without approval or without a blog_posts row', () => {
  assert.throws(
    () => planTransition({ action: 'publish', article: { status: 'SCHEDULED', approved_by: 'a', approved_at: null, blog_post_id: 'b' }, reviewerId: 'x', now: NOW }),
    /no human approval/,
  )
  assert.throws(
    () => planTransition({ action: 'publish', article: { status: 'SCHEDULED', approved_by: 'a', approved_at: 't', blog_post_id: null }, reviewerId: 'x', now: NOW }),
    /not linked to a blog_posts row/,
  )
})

test('publish hops APPROVED through SCHEDULED because that is the only legal path', () => {
  assert.equal(publishTargetStatus('APPROVED'), 'SCHEDULED')
  assert.equal(publishTargetStatus('SCHEDULED'), 'SCHEDULED')
  const plan = planTransition({
    action: 'publish',
    article: { status: 'APPROVED', approved_by: 'a', approved_at: 't', blog_post_id: 'blog-9', title: 'T', body: 'B' },
    reviewerId: 'admin-1',
    now: NOW,
  })
  assert.equal(plan.to, 'PUBLISHED')
  assert.equal(plan.viaSchedule, true)
  assert.equal(plan.blogPostId, 'blog-9')
  assert.equal(plan.updates.published_at, NOW)
})

test('reject and request_revision append a review; revise returns the article to DRAFT with a revision', () => {
  const rejected = planTransition({
    action: 'reject',
    article: { status: 'READY_FOR_REVIEW', title: 'T', body: 'B' },
    reviewerId: 'admin-1',
    comments: 'Off-brand',
    now: NOW,
  })
  assert.equal(rejected.to, 'REJECTED')
  assert.equal(rejected.review.status, 'rejected')
  assert.equal(rejected.review.comments, 'Off-brand')

  const revised = planTransition({
    action: 'revise',
    article: { status: 'REVISION_REQUESTED', title: 'Old', body: 'Old body' },
    reviewerId: 'admin-1',
    title: 'New title',
    body: 'New body text here',
    comments: 'tighten intro',
    now: NOW,
  })
  assert.equal(revised.to, 'DRAFT')
  assert.equal(revised.updates.title, 'New title')
  assert.equal(revised.revision.change_summary, 'tighten intro')
})

test('the revise button works from the two statuses that show it (RN-S29)', () => {
  // The admin-server engine forbade DRAFT as a human target from anywhere, so
  // `revise` could only ever return 409 while the panel offered it on exactly
  // these two rows. The port closes that gap without opening an approval path.
  assert.equal(canTransition('REVISION_REQUESTED', 'DRAFT', 'human', { reviewerId: 'u1' }), true)
  assert.equal(canTransition('FAILED_VALIDATION', 'DRAFT', 'human', { reviewerId: 'u1' }), true)
  assert.equal(canTransition('REVISION_REQUESTED', 'DRAFT', 'automation'), false, 'automation may not rewrite drafts')
  assert.equal(canTransition('PUBLISHED', 'DRAFT', 'human', { reviewerId: 'u1' }), false, 'live copy is not editable this way')

  for (const status of ['REVISION_REQUESTED', 'FAILED_VALIDATION']) {
    const plan = planTransition({
      action: 'revise',
      article: { status, title: 'Old', body: 'Old body' },
      reviewerId: 'admin-1',
      title: 'New title',
      body: 'New body text here',
      now: NOW,
    })
    assert.equal(plan.to, 'DRAFT')
    assert.equal(plan.revision.editor_id, 'admin-1')
  }
})

test('a transition from an unknown status is refused', () => {
  assert.throws(() => planTransition({ action: 'submit', article: { status: 'PUBLISHED_X' }, now: NOW }), /Unknown article status/)
  assert.throws(() => planTransition({ action: 'dance', article: { status: 'DRAFT' }, now: NOW }), /Unsupported action/)
})

// --- column decoding ------------------------------------------------------

test('list and object columns decode whatever D1 stored, including junk', () => {
  assert.deepEqual(jsonList('["a","b",3]'), ['a', 'b'])
  assert.deepEqual(jsonList(['x']), ['x'])
  assert.deepEqual(jsonList(null), [])
  assert.deepEqual(jsonList('not json'), [])
  assert.deepEqual(jsonObject('{"passed":true}'), { passed: true })
  assert.deepEqual(jsonObject('[]'), {})
  assert.equal(booleanFlag('1'), true)
  assert.equal(booleanFlag(0), false)
  assert.equal(booleanFlag(false), false)
})

test('rows arrive in the shapes the panel renders', () => {
  const settings = settingsRow({
    id: 'default',
    weekly_target: '4',
    preferred_categories: '["guides"]',
    generation_enabled: 0,
    approved_source_domains: 'garbage',
  })
  assert.equal(settings.weekly_target, 4)
  assert.deepEqual(settings.preferred_categories, ['guides'])
  assert.equal(settings.generation_enabled, false)
  assert.equal(settings.approval_required, true, 'approval is never reported as switchable')
  assert.deepEqual(settings.approved_source_domains, [])

  const article = articleRow({
    id: 'a1',
    title: 'T',
    slug: 't',
    status: 'READY_FOR_REVIEW',
    source_type: 'automation',
    language: 'en',
    supporting_keywords: '["kelowna"]',
    validation_report: '{"passed":true}',
    jobs: [{ provider: 'hudsai', model: 'hermes-agent', status: 'success' }],
    topic_title: 'Lake views',
    topic_keyword: 'kelowna lakefront',
  })
  assert.deepEqual(article.supporting_keywords, ['kelowna'])
  assert.deepEqual(article.validation_report, { passed: true })
  assert.deepEqual(article.content_generation_jobs, [{ provider: 'hudsai', model: 'hermes-agent', status: 'success' }])
  assert.deepEqual(article.content_topics, { title: 'Lake views', target_keyword: 'kelowna lakefront' })

  assert.equal(jobRow({ id: 'j1', status: 'queued', attempt_count: '2' }).attempt_count, 2)
  assert.equal(topicRow({ id: 't1', supporting_keywords: '["a"]', status: 'IDEA' }).supporting_keywords[0], 'a')
})

test('slugify folds accents and uniqueSlug is deterministic for a salt', () => {
  assert.equal(slugify('Célsius — Kelowna 2026!'), 'celsius-kelowna-2026')
  assert.equal(uniqueSlug('Lake views', 'abc123'), 'lake-views-abc123')
  assert.equal(uniqueSlug('', 'zz'), 'article-zz')
})

test('isApprovedUrl matches hosts, not substrings', () => {
  assert.equal(isApprovedUrl('https://www.gov.bc.ca/x', ['gov.bc.ca']), true)
  assert.equal(isApprovedUrl('https://news.gov.bc.ca/x', ['gov.bc.ca']), true)
  assert.equal(isApprovedUrl('https://nic.ca/x', ['ca']), false, 'a bare TLD must not admit nic.ca')
  assert.equal(isApprovedUrl('https://deep.gov.bc.ca/x', ['gov.bc.ca']), true)
  assert.equal(isApprovedUrl('https://gov.bc.ca/x', ['.gov.bc.ca']), true, 'a pasted leading dot is not a second domain')
  assert.equal(isApprovedUrl('https://notgov.bc.ca/x', ['gov.bc.ca']), false, 'labels break at dots, not characters')
  assert.equal(isApprovedUrl('https://gov.bc.ca.evil.test/x', ['gov.bc.ca']), false)
  assert.equal(isApprovedUrl('not a url', ['gov.bc.ca']), false)
  assert.equal(isApprovedUrl('https://gov.bc.ca', []), false)
})

// --- the generation payload ----------------------------------------------

const settings = {
  default_language: 'en',
  preferred_word_count: 900,
  brand_voice: 'Warm and precise.',
  approved_source_domains: ['gov.bc.ca'],
  image_license: 'Unverified — do not publish without review.',
}

test('the prompt carries approved sources only and says so in warnings', () => {
  const payload = buildGenerationPayload({
    topic: { id: 'topic-1', title: 'Kelowna lakefront rentals', description: 'Brief', target_keyword: 'kelowna', supporting_keywords: '["lakefront"]' },
    settings,
    sources: [
      { source_title: 'BC laws', source_url: 'https://www.gov.bc.ca/short-term-rents', publisher: 'BC', claim_summary: 'Rules' },
      { source_title: 'Blog spam', source_url: 'https://random-forum.test/thread', publisher: null },
      { source_title: 'Broken', source_url: 'ht!tp://nope' },
    ],
  })
  assert.equal(payload.approvedSources.length, 1)
  assert.equal(payload.heldSources.length, 2)
  assert.match(payload.warnings[0], /2 research source\(s\) were held back/)
  const user = JSON.parse(payload.messages[1].content)
  assert.deepEqual(user.approved_sources.map((source) => source.url), ['https://www.gov.bc.ca/short-term-rents'])
  assert.equal(user.supporting_keywords[0], 'lakefront')
  assert.equal(payload.idempotency_key, `generate-topic-1-${PROMPT_VERSION}`)
})

test('the system message forbids invented figures and demands strict JSON', () => {
  const payload = buildGenerationPayload({ topic: { id: 't', title: 'A' }, settings })
  const system = payload.messages[0].content
  assert.match(system, /Never invent property details, prices, availability/)
  assert.match(system, /Return strict JSON only/)
  // Hermes writes real newline bytes into the Markdown body often enough to matter,
  // so the instruction that forbids them is part of the contract, not decoration.
  assert.match(system, /never as a real newline/)
  assert.match(system, /about 900 words/)
  assert.match(system, /Warm and precise\./)
  assert.equal(payload.messages[1].role, 'user')
  assert.equal(payload.model, 'hermes-agent')
  // Raised from 0.4 on 2026-12-05: three consecutive staging drafts opened with the
  // same construction, which is what a low temperature buys. The JSON contract is
  // guarded by parseDraft's repair, not by sampling cold.
  assert.equal(payload.temperature, 0.65)
  assert.ok(payload.max_tokens >= 2000, 'a short brief still gets room for the JSON wrapper')
})

test('a settings blob with an absurd word target is clamped, not forwarded', () => {
  const payload = buildGenerationPayload({ topic: { id: 't', title: 'A' }, settings: { ...settings, preferred_word_count: 999999 } })
  assert.match(payload.messages[0].content, /about 5000 words/)
})

// --- parsing and validation ---------------------------------------------

const goodBody = [
  '## Booking a lakefront stay',
  '',
  'Kelowna sits on Okanagan Lake, and the short-term rental rules are set by the province. '.repeat(45),
  '',
  '## What to confirm before you book',
  '',
  'Ask the host how those rules apply to a stay of a month or more. '.repeat(30),
  'See the province for the current rules: https://www.gov.bc.ca/short-term-rents',
].join('\n')

test('parseDraft reads plain JSON, fenced JSON and JSON inside prose', () => {
  const draft = { title: 'Lake views', excerpt: 'A guide.', body: goodBody, metaTitle: 'Lake views', metaDescription: 'A guide.' }
  assert.equal(parseDraft(JSON.stringify(draft)).ok, true)
  assert.equal(parseDraft('```json\n' + JSON.stringify(draft) + '\n```').ok, true)
  assert.equal(parseDraft(`Here is the draft you asked for:\n${JSON.stringify(draft)}\nHope that helps!`).ok, true)
})

test('parseDraft fails rather than inventing a draft', () => {
  assert.equal(parseDraft('').ok, false)
  assert.equal(parseDraft('Prose with no JSON at all.').ok, false)
  assert.equal(parseDraft('{"title":"Only a title"}').ok, false)
  assert.equal(parseDraft('{"title":"","body":"x"}').ok, false)
  assert.match(parseDraft('{"title":"Only a title"}').error, /lacked a title or body/)
})

// The staging run of 2026-12-04 lost three drafts this way: every field was
// present, the body just held real newline bytes, and JSON.parse stopped at the
// first one with "Bad control character in string literal".
test('parseDraft recovers a body whose Markdown newlines were not escaped', () => {
  const raw = [
    '{"title":"Booking a longer stay in B.C.","excerpt":"What to settle up front.","body":"',
    '## Why the agreement matters',
    '',
    'Decide who handles repairs before you commit.',
    '## What to check',
    '',
    'Term, inclusions, upkeep, disputes."',
    '}',
  ].join('\n')
  assert.throws(() => JSON.parse(raw), /control character/i, 'the fixture must stay invalid JSON')

  const result = parseDraft(raw)
  assert.equal(result.ok, true, result.error)
  assert.equal(result.repaired, true)
  assert.equal(result.draft.title, 'Booking a longer stay in B.C.')
  assert.match(result.draft.body, /^## Why the agreement matters\n\nDecide who handles/)
  assert.ok(result.draft.body.includes('\n\n'), 'the Markdown paragraph breaks survive')
})

test('the repair is a no-op on JSON the provider escaped correctly', () => {
  const draft = {
    title: 'Quotes "and" backslashes',
    excerpt: 'A guide.',
    body: 'Line one\nLine two\nTab\there\nWindows: C:\\path\\file\nEmoji and ünïcode are fine',
    metaTitle: 'Quotes',
    metaDescription: 'A guide.',
  }
  const result = parseDraft(JSON.stringify(draft))
  assert.equal(result.ok, true)
  assert.equal(result.repaired, false, 'a strict parse never reaches the repair')
  assert.equal(result.draft.body, draft.body)

  const pretty = `{\n  "title": "Pretty printed",\n  "body": "Newlines between keys are legal"\n}\n`
  assert.equal(parseDraft(pretty).repaired, false)
})

test('escaping happens inside strings only, so loose JSON stays invalid', () => {
  assert.equal(escapeControlCharsInStrings('{"a": "b\nc"}'), '{"a": "b\\nc"}')
  assert.equal(escapeControlCharsInStrings('{"a":\n  "b"}'), '{"a":\n  "b"}', 'structural whitespace is untouched')
  assert.equal(escapeControlCharsInStrings('"ends with a quote: \\""'), '"ends with a quote: \\""')
  assert.equal(parseDraft('{"title":"T","body":"b",}').ok, false, 'a trailing comma is still not JSON')
  assert.equal(parseDraft("{'title':'T','body':'b'}").ok, false, 'single quotes are still not JSON')
})

test('validateDraft passes a sourced draft and lists what a reviewer must still confirm', () => {
  const result = validateDraft({
    draft: { title: 'Lakefront stays in Kelowna', excerpt: 'A practical guide.', body: goodBody, meta_title: 'Lakefront stays in Kelowna' },
    settings,
    sources: [{ source_url: 'https://www.gov.bc.ca/short-term-rents' }],
  })
  assert.equal(result.passed, true, JSON.stringify(result.checks))
  assert.ok(result.warnings.length >= 0)
})

test('validateDraft refuses a short body, a placeholder and an unapproved link', () => {
  const short = validateDraft({ draft: { title: 'Lakefront stays in Kelowna', body: 'Too short.' }, settings })
  assert.equal(short.passed, false)
  assert.ok(short.checks.some((check) => !check.passed && check.name === 'body_present'))

  const placeholder = validateDraft({ draft: { title: 'Lakefront stays in Kelowna', body: `${goodBody} TODO: confirm price` }, settings })
  assert.equal(placeholder.passed, false)
  assert.ok(placeholder.checks.some((check) => check.name === 'no_placeholder_markers' && !check.passed))

  const strayLink = validateDraft({ draft: { title: 'Lakefront stays in Kelowna', body: `${goodBody} more at https://rumour.test/x` }, settings })
  assert.equal(strayLink.passed, false)
  assert.match(strayLink.checks.find((check) => check.name === 'external_links_approved').detail, /rumour\.test/)
})

test('links are a hard failure when no source domains are approved', () => {
  const result = validateDraft({
    draft: { title: 'Lakefront stays in Kelowna', body: `${goodBody} https://random.test/x` },
    settings: { ...settings, approved_source_domains: [] },
  })
  assert.equal(result.passed, false)
  assert.equal(result.checks.some((check) => check.name === 'external_links_approved' && !check.passed), true)
})

test('numeric claims are surfaced as warnings, never silently accepted', () => {
  const result = validateDraft({
    draft: { title: 'Lakefront stays in Kelowna', body: `${goodBody} Rates start at $480 per night and it is 5 km from town.` },
    settings,
  })
  assert.match(result.warnings.join(' '), /numeric claim\(s\) need owner or operations confirmation/)
})

// --- weekly sizing --------------------------------------------------------

test('weeklyPlan stops at the remaining target and reports why', () => {
  assert.deepEqual(weeklyPlan({ weeklyTarget: 5, generatedThisWeek: 5, eligibleTopics: 9 }), { toQueue: 0, skipped: 'weekly target met' })
  assert.deepEqual(weeklyPlan({ weeklyTarget: 5, generatedThisWeek: 3, eligibleTopics: 0 }), { toQueue: 0, skipped: 'no eligible topics' })
  assert.deepEqual(weeklyPlan({ weeklyTarget: 5, generatedThisWeek: 0, eligibleTopics: 2 }), { toQueue: 2, skipped: null })
  assert.deepEqual(weeklyPlan({ weeklyTarget: 2, generatedThisWeek: 0, eligibleTopics: 20 }), { toQueue: 2, skipped: null })
  assert.deepEqual(weeklyPlan({ weeklyTarget: 0, generatedThisWeek: 0, eligibleTopics: 4 }), { toQueue: 0, skipped: 'weekly target met' })
})

// --- the queue against real SQL ------------------------------------------

test('the migration creates the tables the panel reads and seeds the settings row', () => {
  const database = db()
  const tables = database.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'content_%' ORDER BY name`)
    .all().map((row) => row.name)
  assert.deepEqual(tables, [
    'content_article_revisions',
    'content_articles',
    'content_automation_settings',
    'content_generation_jobs',
    'content_media',
    'content_publication_jobs',
    'content_research_sources',
    'content_reviews',
    'content_topics',
  ])
  const seeded = database.prepare('SELECT * FROM content_automation_settings WHERE id = ?').get('default')
  assert.equal(seeded.weekly_target, 5)
  assert.equal(seeded.generation_enabled, 0, 'generation stays off until an admin turns it on')
  assert.equal(seeded.approval_required, 1)
})

test('ADR-004 is enforced by the column, not only by the handler', () => {
  const database = db()
  assert.throws(
    () => database.prepare('UPDATE content_automation_settings SET approval_required = 0 WHERE id = ?').run('default'),
    /CHECK constraint failed/,
  )
})

test('the claim is atomic and a second runner gets nothing', () => {
  const database = db()
  topic(database)
  queued(database, 'job-1', { key: 'k1' })

  const candidate = database.prepare(oldestQueuedJob().sql).get(...oldestQueuedJob().params)
  assert.equal(candidate.id, 'job-1')
  assert.equal(run(database, claimJobQuery('job-1', NOW)).changes, 1)
  assert.equal(run(database, claimJobQuery('job-1', NOW)).changes, 0, 'the same job cannot be claimed twice')

  const row = database.prepare('SELECT * FROM content_generation_jobs WHERE id = ?').get('job-1')
  assert.equal(row.status, 'running')
  assert.equal(row.attempt_count, 0, 'a claim spends nothing; only a report of a generation counts')
  assert.equal(row.claimed_at, NOW)
})

test('a job that has already used its attempts cannot be claimed', () => {
  const database = db()
  topic(database)
  queued(database, 'job-2', { key: 'k2' })
  database.prepare('UPDATE content_generation_jobs SET attempt_count = 3 WHERE id = ?').run('job-2')
  assert.equal(run(database, claimJobQuery('job-2', NOW, 3)).changes, 0)
})

test('a dead runner releases its job and a fresh claim is left alone', () => {
  const database = db()
  topic(database)
  queued(database, 'job-3', { key: 'k3' })
  queued(database, 'job-4', { key: 'k4' })
  run(database, claimJobQuery('job-3', '2026-12-04T11:00:00.000Z'))
  run(database, claimJobQuery('job-4', '2026-12-04T11:59:00.000Z'))

  const stale = reapStaleJobsQuery('2026-12-04T12:00:00.000Z', '2026-12-04T11:45:00.000Z', 900)
  assert.equal(database.prepare(stale.sql).run(...stale.params).changes, 1)

  // node:sqlite hands back null-prototype rows, so compare plain shapes.
  const rows = database
    .prepare('SELECT id, status, last_error FROM content_generation_jobs ORDER BY id')
    .all()
    .map(({ id, status, last_error }) => ({ id, status, last_error }))
  assert.deepEqual(rows, [
    { id: 'job-3', status: 'queued', last_error: 'claim expired without a result' },
    { id: 'job-4', status: 'running', last_error: null },
  ])
  assert.equal(isStale('2026-12-04T11:00:00.000Z', Date.parse('2026-12-04T12:00:00.000Z'), 900), true)
  assert.equal(isStale('2026-12-04T11:59:00.000Z', Date.parse('2026-12-04T12:00:00.000Z'), 900), false)
  assert.equal(isStale(null, Date.parse('2026-12-04T12:00:00.000Z')), false)
})

test('a duplicate idempotency key cannot queue the same topic twice', () => {
  const database = db()
  topic(database)
  queued(database, 'job-5', { key: 'same' })
  assert.throws(() => queued(database, 'job-6', { key: 'same' }), /UNIQUE constraint failed/)
})

// The panel's Generate button died with 500 enqueue_failed on any topic it had
// drafted once, because a finished job kept the key reserved forever.
test('a finished job frees its key, so a topic can be queued again', () => {
  const database = db()
  topic(database)
  queued(database, 'job-first', { key: 'retry-me' })
  database.prepare(`UPDATE content_generation_jobs SET status = 'failed', last_error = 'provider output was not valid JSON' WHERE id = 'job-first'`).run()

  assert.doesNotThrow(() => queued(database, 'job-second', { key: 'retry-me' }))
  const failed = database.prepare('SELECT status, last_error, attempt_count FROM content_generation_jobs WHERE id = ?').get('job-first')
  // node:sqlite rows are null-prototype, so deepEqual needs a plain copy.
  assert.deepEqual({ ...failed }, { status: 'failed', last_error: 'provider output was not valid JSON', attempt_count: 0 }, 'the old row stays as history')
  // …and while the new attempt is live the key is reserved again.
  assert.throws(() => queued(database, 'job-third', { key: 'retry-me' }), /UNIQUE constraint failed/)

  const other = db()
  topic(other)
  queued(other, 'job-done', { key: 'won' })
  other.prepare(`UPDATE content_generation_jobs SET status = 'success' WHERE id = 'job-done'`).run()
  assert.doesNotThrow(() => queued(other, 'job-again', { key: 'won' }), 'a published draft must not lock the topic either')
})

test('the unique index and the reuse query agree on what pending means', () => {
  const database = db()
  const index = database
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_content_jobs_idempotency'")
    .get()
  assert.match(index.sql, /"idempotency_key" IS NOT NULL AND "status" IN \('queued', 'running'\)/)
  // worker/src/index.ts queueGenerationJob() filters on the same two states; if
  // either list changes alone, a re-queue is either a 500 or a duplicate job.
  const handler = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  const reuse = handler.match(/FROM "content_generation_jobs" WHERE "idempotency_key" = \? AND "status" IN \(([^)]*)\)/)
  assert.ok(reuse, 'queueGenerationJob no longer reads its reuse query the way this test expects')
  assert.equal(reuse[1].replace(/\s/g, ''), "'queued','running'", 'the index predicate drifted away from the handler')
})

test('jobs are capped at 3 reported attempts, so a poisoned brief cannot loop forever', () => {
  const database = db()
  topic(database)
  queued(database, 'job-7', { key: 'k7' })
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    assert.equal(run(database, claimJobQuery('job-7', `2026-12-04T1${attempt}:00:00.000Z`, 3)).changes, 1)
    const outcome = reportOutcomeJobQuery('job-7', `2026-12-04T1${attempt}:30:00.000Z`, 'provider failed', 'queued')
    assert.equal(run(database, outcome).changes, 1, 'a report lands only while the runner holds the job')
  }
  const row = database.prepare('SELECT status, attempt_count, last_error FROM content_generation_jobs WHERE id = ?').get('job-7')
  assert.deepEqual({ ...row }, { status: 'queued', attempt_count: 3, last_error: 'provider failed' })
  assert.equal(run(database, claimJobQuery('job-7', NOW, 3)).changes, 0)
})

// Measured at the route: 79 of the 24,598 claim polls the staging log holds for 2026-12-05 to
// 12-10 ended 499 with 0 bytes written -- one poll in 311 -- and each of 2026-12-10's 20 lands
// within a second of a runner tick_failed. The claim committed in D1 and nobody read the
// response, so under claim-time attempt counting three of those silently used up a topic's
// three attempts.
test('a claim whose response never reached the runner costs no attempt', () => {
  const database = db()
  topic(database)
  queued(database, 'job-lost', { key: 'lost' })

  for (let round = 1; round <= 3; round += 1) {
    const claimed = `2026-12-04T0${round}:00:00.000Z`
    assert.equal(run(database, claimJobQuery('job-lost', claimed, 3)).changes, 1)
    const reap = reapStaleJobsQuery(`2026-12-04T0${round}:16:00.000Z`, `2026-12-04T0${round}:01:00.000Z`, 900)
    assert.equal(run(database, reap).changes, 1, 'the stale reap is what frees a job no one is holding')
    const row = database.prepare('SELECT status, attempt_count FROM content_generation_jobs WHERE id = ?').get('job-lost')
    assert.equal(row.attempt_count, 0, `attempt ${round} was never generated, so it is not an attempt`)
    assert.equal(row.status, 'queued')
  }

  // Still claimable, and still counted as work by the idle poll.
  assert.equal(run(database, claimJobQuery('job-lost', NOW, 3)).changes, 1)
  const claimable = database.prepare(claimableQueuedCountQuery(3).sql).get(...claimableQueuedCountQuery(3).params)
  assert.equal(claimable.count, 0, 'the row is running now, not queued')
})

// The old selector was `ORDER BY created_at LIMIT 1` with no attempt filter and the
// claim was the only writer of the count, so an exhausted head was returned forever and
// every job behind it starved. scratch/runner-wedge-proof.mjs reproduces that against
// the pre-fix builders; this is the same shape with the fix in place.
test('a queued row at the cap can be retired so the job behind it is reachable', () => {
  const database = db()
  topic(database)
  queued(database, 'job-old', { key: 'old', created_at: '2026-12-04T09:00:00.000Z' })
  database.prepare('UPDATE content_generation_jobs SET attempt_count = 3 WHERE id = ?').run('job-old')
  queued(database, 'job-new', { key: 'new', created_at: '2026-12-04T10:00:00.000Z' })

  const head = database.prepare(oldestQueuedJob().sql).get(...oldestQueuedJob().params)
  assert.equal(head.id, 'job-old', 'the selector stays unfiltered so a stuck head is visible instead of hidden')
  assert.equal(head.attempt_count, 3, 'the count travels with the id so the caller can name the condition')

  assert.equal(run(database, terminaliseExhaustedJobQuery('job-new', NOW, 3)).changes, 0, 'a claimable row is never retired')
  assert.equal(run(database, terminaliseExhaustedJobQuery('job-old', NOW, 3)).changes, 1)
  assert.equal(run(database, terminaliseExhaustedJobQuery('job-old', NOW, 3)).changes, 0, 'retiring is idempotent')

  const retired = database.prepare('SELECT status, last_error, completed_at FROM content_generation_jobs WHERE id = ?').get('job-old')
  assert.equal(retired.status, 'failed')
  assert.equal(retired.last_error, 'attempts exhausted without a report')
  assert.equal(retired.completed_at, NOW, 'a terminal row stamps its end, or the panel shows a failure still in flight')

  const next = database.prepare(oldestQueuedJob().sql).get(...oldestQueuedJob().params)
  assert.equal(next.id, 'job-new')
  assert.equal(run(database, claimJobQuery('job-new', NOW, 3)).changes, 1, 'the healthy job is claimable again')
})

test('a report counts one attempt and cannot resurrect a row it no longer holds', () => {
  const database = db()
  topic(database)
  queued(database, 'job-report', { key: 'report' })
  run(database, claimJobQuery('job-report', '2026-12-04T11:00:00.000Z', 3))

  assert.equal(run(database, reportOutcomeJobQuery('job-report', '2026-12-04T11:05:00.000Z', 'bad json', 'queued')).changes, 1)
  const requeued = database.prepare('SELECT status, attempt_count, claimed_at, completed_at, last_error FROM content_generation_jobs WHERE id = ?').get('job-report')
  assert.deepEqual({ ...requeued }, {
    status: 'queued', attempt_count: 1, claimed_at: null, completed_at: null, last_error: 'bad json',
  }, 'a re-queue is not a completion')

  // The runner that reported is gone; the row is queued again, so its late second
  // report must not count the same generation twice.
  assert.equal(run(database, reportOutcomeJobQuery('job-report', '2026-12-04T11:06:00.000Z', 'bad json', 'queued')).changes, 0)

  run(database, claimJobQuery('job-report', '2026-12-04T12:00:00.000Z', 3))
  assert.equal(run(database, reportOutcomeJobQuery('job-report', '2026-12-04T12:05:00.000Z', 'provider down', 'failed')).changes, 1)
  const failed = database.prepare('SELECT status, attempt_count, completed_at FROM content_generation_jobs WHERE id = ?').get('job-report')
  assert.equal(failed.status, 'failed')
  assert.equal(failed.attempt_count, 2)
  assert.equal(failed.completed_at, '2026-12-04T12:05:00.000Z', 'the terminal report stamps completed_at')
})

test('the reap gate agrees with the reap so an idle queue costs a read, not a write', () => {
  const database = db()
  topic(database)
  const olderThan = '2026-12-04T11:45:00.000Z'
  const gate = () => database.prepare(hasStaleJobQuery(olderThan).sql).get(...hasStaleJobQuery(olderThan).params)

  assert.ok(!gate(), 'an empty queue says no')
  assert.equal(run(database, reapStaleJobsQuery(NOW, olderThan, 900)).changes, 0, 'and nothing needed reaping')

  queued(database, 'job-live', { key: 'live' })
  queued(database, 'job-late', { key: 'late' })
  run(database, claimJobQuery('job-live', '2026-12-04T11:50:00.000Z', 3))
  run(database, claimJobQuery('job-late', '2026-12-04T11:00:00.000Z', 3))
  assert.equal(gate().one, 1, 'the stale claim says yes')
  assert.equal(run(database, reapStaleJobsQuery(NOW, olderThan, 900)).changes, 1, 'gate and reap agree on the same row')

  // A running row with no claim timestamp is invisible to both, so the gate can never
  // talk the poll out of a reap the update would have made. job-live stays running
  // inside the window, which is the other half of the same argument.
  database.prepare('UPDATE content_generation_jobs SET claimed_at = NULL WHERE id = ?').run('job-late')
  assert.ok(!gate(), 'no claimed_at is not stale, and the update would not have touched that row either')
})

test('the idle poll counts only the jobs a claim can still take', () => {
  const database = db()
  topic(database)
  queued(database, 'job-a', { key: 'a' })
  queued(database, 'job-b', { key: 'b' })
  queued(database, 'job-c', { key: 'c' })
  database.prepare('UPDATE content_generation_jobs SET attempt_count = 3 WHERE id = ?').run('job-b')
  database.prepare(`UPDATE content_generation_jobs SET status = 'running' WHERE id = ?`).run('job-a')

  const claimable = database.prepare(claimableQueuedCountQuery(3).sql).get(...claimableQueuedCountQuery(3).params)
  assert.equal(claimable.count, 1, 'one queued and claimable; the running row and the exhausted row are not work')
  const all = database.prepare(`SELECT COUNT(*) AS count FROM content_generation_jobs WHERE "status" = 'queued'`).get()
  assert.equal(all.count, 2, 'which is exactly what the old figure could not say')
})

test('attempt accounting lives in the reports, not in the claim', () => {
  // index.ts is where the rule can silently come back, and only the sim exercises it.
  const handler = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  const uses = (needle) => handler.split(needle).length - 1

  assert.equal(uses('claimJobQuery('), 1, 'the claim is built in one place, so the increment cannot be re-added elsewhere')
  assert.equal(uses('reportOutcomeJobQuery('), 2, 'the 422 draft report and the /fail report both go through the builder')
  assert.equal(uses('terminaliseExhaustedJobQuery('), 1)
  assert.equal(uses('reapStaleJobsQuery('), 1)
  assert.doesNotMatch(handler, /SET "status" = \?, "claimed_at" = NULL, "last_error" = \?/, 'the hand-written re-queue UPDATE is back, without the running guard')
  assert.match(handler, /SET "status" = 'success', "attempt_count" = "attempt_count" \+ 1/, 'a reported success is still an attempt in the panel')
})

// --- runner auth ---------------------------------------------------------

test('an unset runner token matches nothing', async () => {
  assert.equal(await tokenMatches('anything', ''), false)
  assert.equal(await tokenMatches('', 'secret'), false)
  assert.equal(await tokenMatches(undefined, 'secret'), false)
  assert.equal(await tokenMatches('secret', 'secret'), true)
  assert.equal(await tokenMatches('SECRET', 'secret'), false)
  assert.equal(await tokenMatches('a'.repeat(40), 'b'.repeat(40)), false, 'equal length, different bytes')
})

test('bearer tokens parse whatever casing the client used', () => {
  assert.equal(bearerToken('Bearer abc123'), 'abc123')
  assert.equal(bearerToken('bearer  abc123 '), 'abc123')
  assert.equal(bearerToken('Basic abc123'), '')
  assert.equal(bearerToken(null), '')
})

// --- the declared boundary -------------------------------------------------

const DECLARATIONS = readFileSync(new URL('../src/content-automation.d.mts', import.meta.url), 'utf8')

test('content-automation.d.mts declares exactly the runtime exports', () => {
  // index.ts is compiled against the .d.mts, not the .mjs: a name missing here
  // is an "unresolved import" at build time, and a stale one hides a renamed rule.
  const declared = [...DECLARATIONS.matchAll(/^export\s+(?:declare\s+)?(?:const|let|function|async\s+function|class)\s+([A-Za-z0-9_$]+)/gm)]
    .map((match) => match[1])
  const runtime = Object.keys(automation)

  assert.ok(declared.length >= 30, `only ${declared.length} declarations parsed`)
  assert.deepEqual(runtime.filter((name) => !declared.includes(name)), [], 'runtime export with no declaration')
  assert.deepEqual(declared.filter((name) => !runtime.includes(name)), [], 'declaration with no runtime export')
})

// --- markdown, covers and property links ------------------------------------
//
// The engine hands a model Markdown and the blog page renders blog_posts.content
// through dangerouslySetInnerHTML. All twenty published posts on staging are HTML,
// so this converter is the only thing standing between a generated draft and a
// reader seeing a literal "## " on the page.

const PROPERTIES = [
  { id: 'p1', slug: 'chateau-okanagan', title: 'Chateau Okanagan', location: '{"name":"Kelowna"}', featured_image_url: 'https://host/media/properties/chateau.jpg', is_featured: 0 },
  { id: 'p2', slug: 'belmont-estate', title: 'Belmont Estate', location: '{"name":"Whistler"}', featured_image_url: 'https://host/media/properties/belmont.jpg', is_featured: 1 },
  { id: 'p3', slug: 'catbird-house', title: 'Catbird House', location: '{"name":"Peachland"}', featured_image_url: '', is_featured: 0 },
]

test('markdownToHtml turns the model contract into the HTML the page renders', () => {
  const html = automation.markdownToHtml([
    '## What to check first',
    '',
    'Read the **term** of the agreement and *what is included*.',
    '',
    '## Getting longer stays right',
    '',
    '- The written term',
    '- Who handles repairs',
    '',
    '1. Book early',
    '2. Ask about upkeep',
  ].join('\n'))

  assert.equal(html,
    '<h2>What to check first</h2>'
    + '<p>Read the <strong>term</strong> of the agreement and <em>what is included</em>.</p>'
    + '<h2>Getting longer stays right</h2>'
    + '<ul><li>The written term</li><li>Who handles repairs</li></ul>'
    + '<ol><li>Book early</li><li>Ask about upkeep</li></ol>')
})

test('markdownToHtml never leaves the document with two h1s', () => {
  // The page header already renders the title, so a body that starts by restating
  // it loses the duplicate and keeps everything else.
  assert.equal(
    automation.markdownToHtml('# Booking a Longer Stay\n\nA paragraph.', { title: 'Booking a longer stay' }),
    '<p>A paragraph.</p>')
  // "#" and "##" both mean "section" coming from a model; both land on h2.
  assert.equal(automation.markdownToHtml('# One\n\n### Three\n\n#### Four'),
    '<h2>One</h2><h3>Three</h3><h4>Four</h4>')
})

test('markdownToHtml escapes markup instead of trusting the model', () => {
  const html = automation.markdownToHtml('Try <script>alert(1)</script> & <img src=x onerror=alert(1)>.')
  // Nothing here is a tag any more: the reader sees the text, the browser runs none of it.
  assert.ok(!html.includes('<script'), `script survived: ${html}`)
  assert.ok(!html.includes('<img'), `img element survived: ${html}`)
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(html.includes('&amp;'))
  assert.equal(html, '<p>Try &lt;script&gt;alert(1)&lt;/script&gt; &amp; &lt;img src=x onerror=alert(1)&gt;.</p>')
})

test('markdownToHtml keeps only hrefs the site can serve', () => {
  const html = automation.markdownToHtml(
    '[Chateau](/properties/chateau-okanagan) [bad](javascript:alert(1)) [rel](//evil.example/x) [out](https://www2.gov.bc.ca/start)')
  assert.ok(html.includes('<a href="/properties/chateau-okanagan">Chateau</a>'))
  assert.ok(html.includes('<a href="https://www2.gov.bc.ca/start">out</a>'))
  assert.ok(!html.includes('javascript:'), html)
  assert.ok(!html.includes('evil.example'), html)
  assert.ok(html.includes('bad') && html.includes('rel'), html)
})

test('markdownToHtml passes an authored HTML body through untouched', () => {
  const legacy = '<h1>Kelowna vs Whistler</h1><p>There’s a real difference.</p><ul><li>Lake</li></ul>'
  assert.equal(automation.markdownToHtml(legacy), legacy)
  assert.equal(automation.isHtmlBody(legacy), true)
  assert.equal(automation.isHtmlBody('## Just markdown'), false)
  assert.equal(automation.isHtmlBody('<article>not a block we vouch for</article>'), false)
  // Detection is about how the body opens: markup dropped into a sentence is not
  // an authored post, and it gets escaped instead of believed.
  assert.equal(automation.isHtmlBody('Try <script>alert(1)</script>'), false)
})

test('an authored HTML body still loses its scripts and handlers', () => {
  const hostile = '<p>Saved copy</p><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">x</a>'
  const out = automation.hardenHtml(hostile)
  assert.ok(out.includes('<p>Saved copy</p>'), out)
  assert.ok(!out.includes('alert'), out)
  assert.ok(!out.includes('<script'), out)
  assert.ok(!out.includes('onerror'), out)
  assert.ok(out.includes('<a href="#">'), out)
})

test('markdownToHtml degrades unknown syntax instead of losing copy', () => {
  assert.equal(automation.markdownToHtml(''), '')
  assert.equal(automation.markdownToHtml('   '), '')
  // An unterminated fence still publishes its text.
  assert.ok(automation.markdownToHtml('```\nkept').includes('kept'))
  // A table is not a format the brief asks for; its words still reach the reader.
  assert.ok(automation.markdownToHtml('| a | b |\n| - | - |\n| 1 | 2 |').includes('1'))
  assert.equal(automation.markdownToHtml('---'), '<hr />')
  // One nesting level survives as a real nested list.
  assert.equal(automation.markdownToHtml('- outer\n  - inner'), '<ul><li>outer<ul><li>inner</li></ul></li></ul>')
  // A wrapped item line stays inside its item rather than becoming a paragraph.
  assert.equal(automation.markdownToHtml('- first half\n  second half'), '<ul><li>first half second half</li></ul>')
})

test('a body cannot claim a property page that does not exist', () => {
  const body = 'See [Chateau](/properties/chateau-okanagan) and [ghost](/properties/villa-that-never-was).'
  assert.deepEqual(automation.propertySlugsIn(body), ['chateau-okanagan', 'villa-that-never-was'])
  assert.deepEqual(automation.unknownPropertyLinks(body, ['chateau-okanagan']), ['villa-that-never-was'])
  assert.deepEqual(automation.unknownPropertyLinks('no links here', ['chateau-okanagan']), [])
  // An absolute URL to our own host is the same link spelled out long.
  assert.deepEqual(automation.propertySlugsIn('[x](https://staging.restnest.ca/properties/belmont-estate)'),
    ['belmont-estate'])
})

test('property rows are reduced to what an article may say', () => {
  const entry = automation.propertyForPrompt(PROPERTIES[0])
  assert.equal(entry.slug, 'chateau-okanagan')
  assert.equal(entry.url, '/properties/chateau-okanagan')
  assert.equal(entry.place, 'Kelowna')
  assert.equal(entry.is_featured, false)
  // Owner contact and rates are not in this shape at all.
  assert.equal('owner_email' in entry, false)
  assert.equal('price_per_night' in entry, false)
})

test('the property shortlist puts pinned homes first, then the destination', () => {
  const picked = automation.pickPropertiesForTopic({
    topic: { destination: 'Kelowna', related_property_ids: '["p2"]' },
    rows: PROPERTIES,
  })
  assert.deepEqual(picked.map((entry) => entry.slug), ['belmont-estate', 'chateau-okanagan', 'catbird-house'])

  const ordered = automation.pickPropertiesForTopic({ topic: { destination: 'Whistler' }, rows: PROPERTIES })
  assert.equal(ordered[0].slug, 'belmont-estate', 'the destination match leads')

  assert.equal(automation.pickPropertiesForTopic({ topic: {}, rows: PROPERTIES, limit: 1 }).length, 1)
})

test('a cover is chosen from the linked home, and an explicit one wins', () => {
  const linked = automation.selectCoverImage({
    article: { title: 'Long stays', body: '[Belmont](/properties/belmont-estate)', destination: 'Peachland' },
    properties: PROPERTIES.map(automation.propertyForPrompt),
  })
  assert.equal(linked.url, 'https://host/media/properties/belmont.jpg')
  assert.equal(linked.source, 'property:belmont-estate')

  assert.equal(
    automation.selectCoverImage({
      article: { featured_image_url: 'https://host/media/blog-images/mine.png', body: '' },
      properties: PROPERTIES.map(automation.propertyForPrompt),
    }).source,
    'explicit')

  // Peachland's only home has no photo, so the fallback is another real one rather
  // than a cover the page would have to invent.
  const noLink = automation.selectCoverImage({
    article: { title: 'T', body: 'no links', destination: 'Whistler' },
    properties: PROPERTIES.map(automation.propertyForPrompt),
  })
  assert.equal(noLink.source, 'property:belmont-estate')

  assert.equal(automation.selectCoverImage({ article: { body: '' }, properties: [] }), null)
})

test('the brief supplies real property URLs and forbids invented ones', () => {
  const properties = automation.pickPropertiesForTopic({ topic: { destination: 'Kelowna' }, rows: PROPERTIES })
  const payload = automation.buildGenerationPayload({
    topic: { id: 'topic-1', title: 'Long stays in Kelowna', destination: 'Kelowna' },
    settings: { preferred_word_count: 1200, default_language: 'en' },
    sources: [],
    properties,
  })
  const system = payload.messages[0].content
  const user = JSON.parse(payload.messages[1].content)

  assert.ok(system.includes('/properties/slug'), 'the model is told the link shape')
  assert.ok(system.includes('Never link a property that is not supplied'))
  assert.deepEqual(user.properties.map((entry) => entry.url),
    ['/properties/chateau-okanagan', '/properties/belmont-estate', '/properties/catbird-house'])
  // The prompt is not given image URLs or bedroom counts; it has no business
  // describing a photo it cannot see.
  assert.equal('image_url' in user.properties[0], false)
  assert.deepEqual(payload.propertyLinks,
    ['/properties/chateau-okanagan', '/properties/belmont-estate', '/properties/catbird-house'])
})

test('a brief with no properties is told to name none', () => {
  const payload = automation.buildGenerationPayload({ topic: { title: 'T' }, settings: {}, sources: [] })
  assert.ok(payload.messages[0].content.includes('do not mention or link any property page'))
  assert.deepEqual(payload.propertyLinks, [])
})

test('a topic that excludes properties outranks the link instruction', () => {
  // The rights-and-responsibilities guide is deliberately about the process, not a
  // place to book. Forcing links there would contradict the brief a human wrote.
  const payload = automation.buildGenerationPayload({
    topic: { title: 'What a tenancy agreement should settle', destination: 'Kelowna' },
    settings: {},
    sources: [],
    properties: automation.pickPropertiesForTopic({ topic: { destination: 'Kelowna' }, rows: PROPERTIES }),
  })
  assert.ok(payload.messages[0].content.includes('follow the topic and link none'))
})

test('the banned phrasings the blog is already known for are banned by name', () => {
  const system = automation.buildGenerationPayload({ topic: { title: 'T' }, settings: {} }).messages[0].content
  for (const phrase of ['delve', 'tapestry', 'seamless', 'There is', 'in conclusion']) {
    assert.ok(system.includes(phrase), `missing ban on "${phrase}"`)
  }
  assert.ok(system.includes('Do not start two paragraphs with the same three words'))
  assert.ok(system.includes('contractions'))
})

test('max_tokens follows the word target instead of truncating it', () => {
  const tokens = (words) => automation.buildGenerationPayload({
    topic: { title: 'T' }, settings: { preferred_word_count: words },
  }).max_tokens
  assert.ok(tokens(300) < tokens(1200), 'a longer brief gets a longer budget')
  assert.ok(tokens(5000) > 3000, 'the top of the settings range cannot fit in the old fixed 3000')
  assert.equal(tokens(5000), 8000, 'and it is still capped')
  assert.equal(tokens(300), 2000, 'with a floor, so the JSON wrapper is never the thing cut')
})

test('validation refuses a wall of text with no headings', () => {
  const prose = 'ten dollars '.repeat(30)
  const flat = automation.validateDraft({
    draft: { title: 'A long enough title', excerpt: '', body: prose.repeat(30) },
    settings: { preferred_word_count: 300, approved_source_domains: '[]' },
  })
  assert.equal(flat.checks.find((check) => check.name === 'structure_present').passed, false,
    'a 900-word body with no heading is a wall, not a page')

  const shaped = automation.validateDraft({
    draft: {
      title: 'A long enough title',
      excerpt: '',
      body: `${prose.repeat(15)}\n\n## What to check\n\n${prose.repeat(15)}\n\n## Before you book\n\n${prose.repeat(5)}`,
    },
    settings: { preferred_word_count: 300, approved_source_domains: '[]' },
  })
  assert.equal(shaped.checks.find((check) => check.name === 'structure_present').passed, true)
})

test('validation catches an invented property link and lets a real one through', () => {
  const properties = automation.pickPropertiesForTopic({ topic: { destination: 'Kelowna' }, rows: PROPERTIES })
  const body = (slug) => `## Section\n\n${'words here '.repeat(60)}[x](/properties/${slug})\n\n## More\n\nDone.`
  const known = automation.validateDraft({
    draft: { title: 'A long enough title', body: body('chateau-okanagan') },
    settings: { preferred_word_count: 300 },
    properties,
  })
  assert.equal(known.checks.find((check) => check.name === 'internal_links_known').passed, true)

  const invented = automation.validateDraft({
    draft: { title: 'A long enough title', body: body('villa-that-never-was') },
    settings: { preferred_word_count: 300 },
    properties,
  })
  assert.equal(invented.passed, false)
  assert.equal(invented.checks.find((check) => check.name === 'internal_links_known').passed, false)

  const silent = automation.validateDraft({
    draft: {
      title: 'A long enough title',
      body: body('chateau-okanagan').replace('/properties/chateau-okanagan', '/blog'),
    },
    settings: { preferred_word_count: 300 },
    properties,
  })
  assert.ok(silent.warnings.some((warning) => warning.includes('nowhere to book')),
    'an article with no booking path is flagged, not failed')
})

test('an absolute link to our own property page is not an unapproved source', () => {
  const result = automation.validateDraft({
    draft: {
      title: 'A long enough title',
      body: `## Section\n\n${'words '.repeat(200)}[x](https://staging.restnest.ca/properties/belmont-estate)`,
    },
    settings: { preferred_word_count: 300, approved_source_domains: '[]' },
    properties: automation.pickPropertiesForTopic({ topic: {}, rows: PROPERTIES }),
  })
  // With no external links left in the body the check is not even raised: an empty
  // allowlist is a reason to flag *outside* links, not our own property pages.
  assert.equal(result.checks.some((check) => check.name === 'external_links_approved' && !check.passed), false,
    JSON.stringify(result.checks))
  assert.equal(result.passed, true, JSON.stringify(result.warnings))
})

// --- brand voice and cover art direction ------------------------------------
//
// The Blanc Page brand strategy (docs/content-engine/RESTNEST_BRAND_GUIDELINES.md)
// is encoded in the generation prompt, the validation warnings, and the cover
// brief. These tests pin the load-bearing strings: a rule that silently drops out
// of the prompt or the brief is a brand regression, not a refactor.

test('the generation prompt carries the brand voice rules', () => {
  const payload = automation.buildGenerationPayload({
    topic: { id: 't-brand', title: 'Winter on the Lake', target_keyword: 'kelowna winter', description: 'What the lake does in winter.', destination: 'Kelowna', category: 'Guides' },
    settings: { preferred_word_count: 1200, approved_source_domains: '[]' },
    sources: [],
    properties: [],
  })
  const system = payload.messages.find((message) => message.role === 'system').content
  assert.ok(system.includes('private hospitality collection rooted in British Columbia'), system)
  assert.ok(system.includes('restrained (one precise detail, not stacked adjectives)'), system)
  assert.ok(system.includes('Never use exclamation points. Never apologise or over-qualify.'), system)
  assert.ok(system.includes('world-class'), system)
  assert.ok(system.includes('could a booking platform have written this'), system)
  assert.ok(system.includes('Target length: about 1200 words.'), system)
})

test('the banned-phrase list names the strategy defaults', () => {
  for (const phrase of ['world-class', 'unforgettable', 'nestled', 'boasts', 'state-of-the-art', 'we are committed to', "whether you're", 'look no further', 'seamless', 'delve']) {
    assert.ok(BRAND_BANNED_PHRASES.includes(phrase), `${phrase} must stay banned`)
  }
})

test('the payload ships a cover brief that follows the photography art direction', () => {
  const payload = automation.buildGenerationPayload({
    topic: { id: 't-cover', title: 'Summer on the Bench', destination: 'Kelowna' },
    settings: {},
    sources: [],
    properties: [],
  })
  const brief = payload.coverBrief
  assert.equal(brief.destination, 'Kelowna')
  assert.ok(brief.prompt.includes('vineyard light and lake warmth'), brief.prompt)
  assert.ok(brief.prompt.includes('Photographed at ground level, not from a drone; no wide-angle distortion.'), brief.prompt)
  assert.ok(brief.prompt.includes('only a hand, feet, or a back turned toward the view -- never a posed face.'), brief.prompt)
  assert.ok(brief.prompt.includes('No HDR, no heavy contrast filters.'), brief.prompt)
  assert.ok(brief.prompt.includes('warm off-black #1A1814, linen cream #F4EFE6, stone grey #B8AFA5'), brief.prompt)
  assert.ok(brief.prompt.includes('vineyard terracotta #A65E3F'), brief.prompt)
  assert.ok(brief.prompt.includes('No text, no logos, no watermark, no border.'), brief.prompt)
  // Retired gold must never appear in the positive prompt, only in the negative.
  assert.ok(!brief.prompt.includes('#C9A14A'), brief.prompt)
  assert.ok(brief.negative.includes('gold #C9A14A'), brief.negative)
  assert.ok(brief.negative.includes('drone'), brief.negative)
  assert.equal(brief.size, '1536x1024')
})

test('the cover brief switches destination palettes and never guesses a place', () => {
  const whistler = automation.buildCoverBrief({ topic: { title: 'Alpine', destination: 'Whistler' }, settings: {} })
  assert.ok(whistler.prompt.includes('slate blue #5F7A8C'), whistler.prompt)

  const coast = automation.buildCoverBrief({ topic: { title: 'Inlet', destination: 'Sunshine Coast' }, settings: {} })
  assert.ok(coast.prompt.includes('grey-green #6E7F76'), coast.prompt)

  const unknown = automation.buildCoverBrief({ topic: { title: 'Somewhere in BC', destination: 'Tofino' }, settings: {} })
  assert.ok(unknown.prompt.includes('slate blue-green #5F7A86'), unknown.prompt)

  const sized = automation.buildCoverBrief({ topic: { title: 'Square', destination: 'Kelowna' }, settings: { cover_image_size: '1024x1024' } })
  assert.equal(sized.size, '1024x1024')
})

test('acceptedCoverUrl only accepts a URL on the configured media host', () => {
  const base = 'https://media-staging.restnest.ca'
  assert.equal(automation.acceptedCoverUrl('https://media-staging.restnest.ca/covers/a.jpg', base), 'https://media-staging.restnest.ca/covers/a.jpg')
  assert.equal(automation.acceptedCoverUrl('https://media-staging.restnest.ca/covers/a.jpg', `${base}/`), 'https://media-staging.restnest.ca/covers/a.jpg')
  assert.equal(automation.acceptedCoverUrl('https://evil.example/covers/a.jpg', base), null)
  assert.equal(automation.acceptedCoverUrl('https://media-staging.restnest.ca.evil.example/covers/a.jpg', base), null)
  // No host to prove against means no acceptance.
  assert.equal(automation.acceptedCoverUrl('https://media-staging.restnest.ca/covers/a.jpg', ''), null)
  assert.equal(automation.acceptedCoverUrl('javascript:alert(1)', base), null)
})

test('validateDraft surfaces banned phrases and exclamation marks as brand voice warnings', () => {
  const dirty = automation.validateDraft({
    draft: {
      title: 'A long enough title',
      body: '## The shape of a stay\n\n'
        + `${'Lake and hill, orchard and shore. '.repeat(30)}`
        + 'It really is Seamless, world-class, and stunning!',
    },
    settings: { preferred_word_count: 300, approved_source_domains: '[]' },
    properties: [],
  })
  assert.ok(dirty.warnings.some((warning) => warning.startsWith('brand voice: 3 banned phrase(s)') && warning.includes('seamless') && warning.includes('world-class')), dirty.warnings.join(' | '))
  assert.ok(dirty.warnings.some((warning) => warning.includes('brand voice: 1 exclamation mark(s)')), dirty.warnings.join(' | '))
  // Warnings, not failures: the reviewer overrules borderline use.
  assert.equal(dirty.passed, true)

  const clean = automation.validateDraft({
    draft: {
      title: 'A long enough title',
      body: `## The shape of a stay\n\n${'Lake and hill, orchard and shore. '.repeat(30)}`,
    },
    settings: { preferred_word_count: 300, approved_source_domains: '[]' },
    properties: [],
  })
  assert.ok(!clean.warnings.some((warning) => warning.startsWith('brand voice')), clean.warnings.join(' | '))
})


// --- auto-publish brand gate (ADR-004 amendment) ---

test('settingsRow surfaces auto_publish_enabled and articleRow surfaces auto_approved', () => {
  const settings = automation.settingsRow({ weekly_target: 5, generation_enabled: 1, auto_publish_enabled: 1 })
  assert.equal(settings.auto_publish_enabled, true)
  assert.equal(automation.settingsRow({}).auto_publish_enabled, false)

  const base = { id: 'a1', title: 'T', slug: 't', status: 'APPROVED', source_type: 'automation', language: 'en' }
  assert.equal(automation.articleRow({ ...base, auto_approved: 1 }).auto_approved, true)
  assert.equal(automation.articleRow(base).auto_approved, false)
})

test('blockingWarnings filters only the config-class warning', () => {
  const config = 'No approved source domains are configured, so the draft carries no citable sources.'
  const real = 'brand voice: 1 exclamation mark(s)'
  assert.deepEqual(automation.blockingWarnings([config, real]), [real])
  assert.deepEqual(automation.blockingWarnings([config]), [])
  assert.deepEqual(automation.blockingWarnings(undefined), [])
  assert.deepEqual(automation.blockingWarnings('not an array'), [])
})

test('autoApproveDecision requires production, the setting, a pass and zero blocking warnings', () => {
  const config = 'No approved source domains are configured, so the draft carries no citable sources.'
  const real = 'The draft links no RestNest property page.'
  // Only the config-class warning rides along: still green.
  assert.equal(automation.autoApproveDecision({ passed: true, warnings: [config], autoPublishEnabled: true, production: true }), true)
  assert.equal(automation.autoApproveDecision({ passed: true, warnings: [], autoPublishEnabled: true, production: true }), true)
  // Every other condition blocks.
  assert.equal(automation.autoApproveDecision({ passed: true, warnings: [real], autoPublishEnabled: true, production: true }), false)
  assert.equal(automation.autoApproveDecision({ passed: true, warnings: [], autoPublishEnabled: false, production: true }), false)
  assert.equal(automation.autoApproveDecision({ passed: true, warnings: [], autoPublishEnabled: true, production: false }), false)
  assert.equal(automation.autoApproveDecision({ passed: false, warnings: [], autoPublishEnabled: true, production: true }), false)
  // Staging never gates, whatever the setting says.
  assert.equal(automation.autoApproveDecision({ passed: true, warnings: [], autoPublishEnabled: true, production: false }), false)
})

test('topicIngestValues accepts grounded topics and rejects invented ones', () => {
  const known = new Set(['prop-1', 'prop-2'])
  const taken = new Set(['already in the queue'])
  const ok = automation.topicIngestValues({
    topic: {
      title: 'A winter weekend on the Sunshine Coast',
      description: 'Where to stay and what to do',
      target_keyword: 'sunshine coast winter stays',
      supporting_keywords: ['sechelt', 'inlet'],
      search_intent: 'informational',
      destination: 'Sunshine Coast',
      related_property_ids: ['prop-1', 'prop-2'],
    },
    existingKeys: taken,
    knownPropertyIds: known,
  })
  assert.equal(ok.ok, true)
  assert.equal(ok.key, 'a winter weekend on the sunshine coast')
  assert.equal(ok.values.destination, 'sunshine coast')
  assert.deepEqual(ok.values.related_property_ids, ['prop-1', 'prop-2'])
  assert.deepEqual(ok.values.supporting_keywords, ['sechelt', 'inlet'])
  assert.equal(ok.values.target_keyword, 'sunshine coast winter stays')

  // Duplicate title against the queue.
  assert.equal(automation.topicIngestValues({ topic: { title: 'Already in the queue' }, existingKeys: taken, knownPropertyIds: known }).error, 'duplicate_title')
  // Too short.
  assert.equal(automation.topicIngestValues({ topic: { title: 'Short' }, existingKeys: new Set(), knownPropertyIds: known }).error, 'title_too_short')
  // A destination the brand has no palette for, and the 'default' fallback is not a destination.
  assert.equal(automation.topicIngestValues({ topic: { title: 'A long enough topic title', destination: 'Tofino' }, existingKeys: new Set(), knownPropertyIds: known }).error, 'unknown_destination')
  assert.equal(automation.topicIngestValues({ topic: { title: 'A long enough topic title', destination: 'default' }, existingKeys: new Set(), knownPropertyIds: known }).error, 'unknown_destination')
  // An invented backlink dies at the gate.
  assert.equal(automation.topicIngestValues({ topic: { title: 'A long enough topic title', related_property_ids: ['prop-9'] }, existingKeys: new Set(), knownPropertyIds: known }).error, 'unknown_property')
  // Keywords are capped at the shared limit.
  const capped = automation.topicIngestValues({
    topic: { title: 'A long enough topic title', supporting_keywords: Array.from({ length: 30 }, (_, index) => `kw-${index}`) },
    existingKeys: new Set(),
    knownPropertyIds: known,
  })
  assert.equal(capped.ok, true)
  assert.ok(capped.values.supporting_keywords.length <= 20, capped.values.supporting_keywords.length)
})

test('the complete INSERT binds auto_approved to the boolean and the job id to its own column', () => {
  // The columns list reads "auto_approved", "generated_by_job_id" -- and the
  // params must bind in that same order. The first production run proved the
  // other order really happens: auto_approved held job UUIDs while the job
  // column held 0/1. This pins the binding sequence so the swap cannot return.
  const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  assert.match(
    source,
    /cover\?\.url \?\? null,\n\s+autoApprove \? 1 : 0,\n\s+id,\n\s+language,/,
    'the article INSERT must bind autoApprove before the job id',
  )
})
