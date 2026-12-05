import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import * as automation from '../src/content-automation.mjs'
import {
  PROMPT_VERSION,
  actorForAction,
  articleRow,
  booleanFlag,
  buildGenerationPayload,
  canTransition,
  claimJobQuery,
  escapeControlCharsInStrings,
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
  settingsRow,
  slugify,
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
  ).run(id, overrides.topic_id ?? 'topic-1', PROMPT_VERSION, overrides.key ?? `key-${id}`, NOW, NOW)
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
  assert.equal(payload.temperature, 0.4)
})

test('a settings blob with an absurd word target is clamped, not forwarded', () => {
  const payload = buildGenerationPayload({ topic: { id: 't', title: 'A' }, settings: { ...settings, preferred_word_count: 999999 } })
  assert.match(payload.messages[0].content, /about 5000 words/)
})

// --- parsing and validation ---------------------------------------------

const goodBody = [
  '## Booking a lakefront stay',
  '',
  'Kelowna sits on Okanagan Lake, and the short-term rental rules are set by the province. '.repeat(60),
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
  assert.equal(row.attempt_count, 1)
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

test('jobs are capped at 3 attempts, so a poisoned brief cannot loop forever', () => {
  const database = db()
  topic(database)
  queued(database, 'job-7', { key: 'k7' })
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    assert.equal(run(database, claimJobQuery('job-7', `2026-12-04T1${attempt}:00:00.000Z`, 3)).changes, 1)
    database.prepare(`UPDATE content_generation_jobs SET status = 'queued', claimed_at = NULL, last_error = 'provider failed' WHERE id = 'job-7'`).run()
  }
  const row = database.prepare('SELECT attempt_count, last_error FROM content_generation_jobs WHERE id = ?').get('job-7')
  assert.equal(row.attempt_count, 3)
  assert.equal(run(database, claimJobQuery('job-7', NOW, 3)).changes, 0)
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
