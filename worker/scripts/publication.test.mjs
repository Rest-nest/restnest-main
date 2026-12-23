import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import {
  PUBLICATION_MAX_ATTEMPTS,
  claimPublicationJobQuery,
  hasStalePublicationJobQuery,
  oldestQueuedPublicationJob,
  publicationJobRow,
  publicationQueuedCountQuery,
  reapStalePublicationJobsQuery,
  reportPublicationOutcomeQuery,
} from '../src/content-automation.mjs'

// The publication queue is the phase-7 twin of the generation queue: the same
// accounting rules (a claim spends nothing, a report counts an attempt, a stale
// running row re-queues) applied to the content_publication_jobs table that the
// 0010 migration extends with claimed_at/updated_at. These tests pin the rules
// on the same sqlite the Worker runs, exactly as content-automation.test.mjs
// pins the generation queue's.

const MIGRATION = readFileSync(new URL('../migrations/0008_content_automation.sql', import.meta.url), 'utf8')
const REQUEUE_MIGRATION = readFileSync(new URL('../migrations/0009_content_job_requeue.sql', import.meta.url), 'utf8')
const PUBLICATION_MIGRATION = readFileSync(new URL('../migrations/0010_publication_queue.sql', import.meta.url), 'utf8')
const NOW = '2026-12-04T12:00:00.000Z'

function db() {
  const database = new DatabaseSync(':memory:')
  database.exec(MIGRATION)
  database.exec(REQUEUE_MIGRATION)
  database.exec(PUBLICATION_MIGRATION)
  return database
}

function run(database, { sql, params }) {
  return database.prepare(sql).run(...params)
}

function queued(database, id = 'pub-1', overrides = {}) {
  database.prepare(
    `INSERT INTO content_publication_jobs (id, article_id, scheduled_at, status, attempts,
      idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, 'queued', 0, ?, ?, ?)`,
  ).run(id, overrides.article_id ?? 'article-1', overrides.scheduled_at ?? null,
    overrides.key ?? `key-${id}`, overrides.created_at ?? NOW, NOW)
  return id
}

test('a publication claim is atomic and spends no attempt', () => {
  const database = db()
  queued(database, 'pub-claim')

  const claim = claimPublicationJobQuery('pub-claim', '2026-12-04T12:01:00.000Z')
  assert.equal(run(database, claim).changes, 1)
  const running = database.prepare('SELECT status, attempts, claimed_at FROM content_publication_jobs WHERE id = ?').get('pub-claim')
  assert.deepEqual({ ...running }, { status: 'running', attempts: 0, claimed_at: '2026-12-04T12:01:00.000Z' },
    'claiming marks running and stamps claimed_at, but the attempt belongs to the report')

  // The atomicity guard: a second runner that picked the same head gets nothing.
  assert.equal(run(database, claimPublicationJobQuery('pub-claim', '2026-12-04T12:01:01.000Z')).changes, 0)
})

test('a success report counts the attempt and stamps published_at; a late one cannot resurrect the row', () => {
  const database = db()
  queued(database, 'pub-success')
  run(database, claimPublicationJobQuery('pub-success', '2026-12-04T12:01:00.000Z'))

  const success = reportPublicationOutcomeQuery('pub-success', '2026-12-04T12:02:00.000Z', null, 'success')
  assert.equal(run(database, success).changes, 1)
  const row = database.prepare('SELECT status, attempts, published_at, claimed_at FROM content_publication_jobs WHERE id = ?').get('pub-success')
  assert.deepEqual({ ...row }, {
    status: 'success', attempts: 1, published_at: '2026-12-04T12:02:00.000Z', claimed_at: null,
  })

  // The runner's report() treats 409 as terminal; here the guard is the same
  // SQL, so a duplicate complete changes nothing.
  assert.equal(run(database, reportPublicationOutcomeQuery('pub-success', '2026-12-04T12:03:00.000Z', null, 'success')).changes, 0)
})

test('a failed report re-queues below the cap and fails the job at it', () => {
  const database = db()
  queued(database, 'pub-fail')
  for (const attempt of [1, 2]) {
    run(database, claimPublicationJobQuery('pub-fail', `2026-12-04T12:0${attempt}:00.000Z`))
    const outcome = reportPublicationOutcomeQuery('pub-fail', `2026-12-04T12:0${attempt}:30.000Z`, `supabase down (${attempt})`, 'queued')
    assert.equal(run(database, outcome).changes, 1)
    const row = database.prepare('SELECT status, attempts, last_error, claimed_at FROM content_publication_jobs WHERE id = ?').get('pub-fail')
    assert.equal(row.status, 'queued', 'under the cap a failure re-queues')
    assert.equal(row.attempts, attempt)
    assert.equal(row.last_error, `supabase down (${attempt})`)
    assert.equal(row.claimed_at, null)
  }
  run(database, claimPublicationJobQuery('pub-fail', '2026-12-04T12:03:00.000Z'))
  const terminal = reportPublicationOutcomeQuery('pub-fail', '2026-12-04T12:03:30.000Z', 'supabase down (3)', 'failed')
  assert.equal(run(database, terminal).changes, 1)
  const failed = database.prepare('SELECT status, attempts FROM content_publication_jobs WHERE id = ?').get('pub-fail')
  assert.equal(failed.status, 'failed')
  assert.equal(failed.attempts, PUBLICATION_MAX_ATTEMPTS, 'the third report ends the job')
})

test('the publication reap gate agrees with the reap so an idle queue costs a read, not a write', () => {
  const database = db()
  const olderThan = '2026-12-04T11:45:00.000Z'
  const gate = () => database.prepare(hasStalePublicationJobQuery(olderThan).sql).get(...hasStalePublicationJobQuery(olderThan).params)

  assert.ok(!gate(), 'an empty queue says no')
  assert.equal(run(database, reapStalePublicationJobsQuery(NOW, olderThan)).changes, 0, 'and nothing needed reaping')

  queued(database, 'pub-live')
  queued(database, 'pub-late')
  run(database, claimPublicationJobQuery('pub-live', '2026-12-04T11:50:00.000Z'))
  run(database, claimPublicationJobQuery('pub-late', '2026-12-04T11:00:00.000Z'))
  assert.equal(gate().one, 1, 'the stale claim says yes')
  assert.equal(run(database, reapStalePublicationJobsQuery(NOW, olderThan)).changes, 1, 'gate and reap agree on the same row')

  const requeued = database.prepare('SELECT status, claimed_at, last_error FROM content_publication_jobs WHERE id = ?').get('pub-late')
  assert.deepEqual({ ...requeued }, { status: 'queued', claimed_at: null, last_error: 'claim expired without a result' })

  // A running row with no claim timestamp is invisible to both, so the gate can
  // never talk the poll out of a reap the update would have made.
  database.prepare('UPDATE content_publication_jobs SET claimed_at = NULL WHERE id = ?').run('pub-late')
  assert.ok(!gate(), 'no claimed_at is not stale')
})

test('the idle poll counts only the publication rows a claim can still take', () => {
  const database = db()
  queued(database, 'pub-a', { key: 'a' })
  queued(database, 'pub-b', { key: 'b' })
  queued(database, 'pub-c', { key: 'c' })
  database.prepare('UPDATE content_publication_jobs SET attempts = 3 WHERE id = ?').run('pub-b')
  database.prepare(`UPDATE content_publication_jobs SET status = 'running' WHERE id = ?`).run('pub-a')

  const claimable = database.prepare(publicationQueuedCountQuery().sql).get(...publicationQueuedCountQuery().params)
  assert.equal(claimable.count, 1, 'one queued and claimable; the running row and the exhausted row are not work')
})

test('the head of the publication queue is the oldest queued row', () => {
  const database = db()
  queued(database, 'pub-newer', { created_at: '2026-12-04T12:00:00.000Z' })
  queued(database, 'pub-older', { created_at: '2026-12-03T09:00:00.000Z' })

  const head = database.prepare(oldestQueuedPublicationJob().sql).get(...oldestQueuedPublicationJob().params)
  assert.deepEqual({ ...head }, { id: 'pub-older', attempts: 0 })
})

test('publicationJobRow maps the joined shape the list and claim handlers select', () => {
  const row = publicationJobRow({
    id: 'pub-1',
    article_id: 'article-1',
    scheduled_at: null,
    status: 'success',
    attempts: 1,
    published_at: NOW,
    last_error: null,
    claimed_at: null,
    created_at: NOW,
    updated_at: NOW,
    slug: 'where-to-stay-in-kelowna',
    title: 'Where to stay in Kelowna',
  })
  assert.deepEqual(row, {
    id: 'pub-1',
    article_id: 'article-1',
    scheduled_at: null,
    status: 'success',
    attempts: 1,
    published_at: NOW,
    last_error: null,
    claimed_at: null,
    created_at: NOW,
    updated_at: NOW,
    slug: 'where-to-stay-in-kelowna',
    title: 'Where to stay in Kelowna',
  })
  assert.equal(publicationJobRow(null), null)
  assert.equal(publicationJobRow({ id: 'pub-2', status: 'queued', created_at: NOW }).slug, null,
    'a plain row read carries no join columns')
})

// --- the handler shape ------------------------------------------------------

test('publication accounting lives in the query builders, not in index.ts', () => {
  const handler = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  const uses = (needle) => handler.split(needle).length - 1

  assert.equal(uses('claimPublicationJobQuery('), 1, 'the publication claim is built in one place')
  assert.equal(uses('reportPublicationOutcomeQuery('), 2, 'the complete and fail reports both go through the builder')
  assert.equal(uses('reapStalePublicationJobsQuery('), 1)
  assert.equal(uses('hasStalePublicationJobQuery('), 1)
  assert.doesNotMatch(handler, /SET "status" = \?, "attempts" = "attempts" \+ 1/, 'an attempt increment written by hand instead of the builder')
  assert.match(handler, /INSERT INTO "content_publication_jobs"/, 'the table is written through the handlers, not ad hoc')
})

test('production enqueues on publish while staging keeps the in-request flip', () => {
  const handler = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
  const uses = (needle) => handler.split(needle).length - 1

  // The production branch enqueues ('queued', 0 attempts); the staging branch
  // records the audit row of the flip that just happened ('success', 1 attempt).
  assert.match(handler, /VALUES \(\?, \?, \?, 'queued', 0, NULL, NULL, \?, \?, \?\)/, 'the production enqueue shape')
  assert.match(handler, /VALUES \(\?, \?, \?, 'success', 1, \?, \?, \?, \?\)/, 'the staging audit-row shape')
  assert.equal(uses(`String(context.env.ENVIRONMENT ?? '') === 'production'`), 1, 'one production gate in the transition handler')
  // The retry route is the only way a failed publication comes back: the state
  // machine's PUBLISHED -> ARCHIVED rule deliberately offers no re-publish.
  assert.match(handler, /"status" = 'queued', "attempts" = 0/, 'the retry reset shape')
})
