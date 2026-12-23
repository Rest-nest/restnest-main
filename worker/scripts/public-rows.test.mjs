import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import {
  ADMIN_ONLY_PROPERTY_COLUMNS,
  PUBLIC_PROPERTY_COLUMNS,
  PUBLIC_PROPERTY_PREDICATE,
  publicPropertyColumnList,
  publicQueryError,
} from '../src/public-rows.mjs'

// RN-S3 is a data-exposure finding, so these tests are written against the
// artefacts that actually decide what leaks: the migration DDL, the two column
// lists, the predicate as SQLite runs it, and the text of the handlers.

const INDEX_TS = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')
const MIGRATION = readFileSync(new URL('../migrations/0001_initial.sql', import.meta.url), 'utf8')
const ADMIN_CLIENT = readFileSync(
  new URL('../../src/lib/restnest-admin.ts', import.meta.url),
  'utf8',
)

function ddlColumns(table) {
  const match = MIGRATION.match(new RegExp(`CREATE TABLE IF NOT EXISTS "${table}" \\(([\\s\\S]*?)\\n\\);`))
  assert.ok(match, `${table} DDL not found in 0001_initial.sql`)
  return match[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('"'))
    .map((line) => line.match(/^"([^"]+)"/)[1])
}

/** A `properties` table built from the real DDL, plus fixtures for each shape. */
function fixtureDb() {
  const db = new DatabaseSync(':memory:')
  db.exec(MIGRATION.match(/CREATE TABLE IF NOT EXISTS "properties" \([\s\S]*?\n\);/)[0])
  const rows = [
    ['visible', 'Published', 0],
    ['null-hidden', 'Published', null],
    ['hidden-one', 'Published', 1],
    ['draft', 'Draft', 0],
    ['lowercase', 'published', 0],
    ['blank', '', 0],
    ['missing-status', null, 0],
  ]
  const insert = db.prepare('INSERT INTO properties (id, slug, status, hidden) VALUES (?, ?, ?, ?)')
  for (const [slug, status, hidden] of rows) insert.run(`prop-${slug}`, slug, status, hidden)
  return db
}

test('the two column lists are an exact, disjoint partition of the table', () => {
  const ddl = ddlColumns('properties')
  const declared = [...PUBLIC_PROPERTY_COLUMNS, ...ADMIN_ONLY_PROPERTY_COLUMNS]
  assert.equal(new Set(declared).size, declared.length, 'a column is listed twice')
  assert.deepEqual([...declared].sort(), [...ddl].sort(), 'public + admin-only must cover every DDL column')
  for (const column of ADMIN_ONLY_PROPERTY_COLUMNS) {
    assert.ok(!PUBLIC_PROPERTY_COLUMNS.includes(column), `${column} is on both lists`)
  }
})

test('the owner, door-address and internal-id columns are staff-only', () => {
  assert.deepEqual([...ADMIN_ONLY_PROPERTY_COLUMNS].sort(), [
    'maps_link',
    'owner_documents',
    'owner_email',
    'owner_name',
    'owner_phone',
    'pid',
    'postal_code',
    'street_address',
  ])
})

test('the columns the public site reads stay public', () => {
  // Each of these was traced to a consumer before being kept; dropping one is a
  // page regression, not a hardening win. See the header of public-rows.mjs.
  for (const column of ['license_number', 'hostaway_listing_id', 'location', 'created_at', 'updated_at', 'image_category_config', 'where_youll_sleep', 'is_password_protected']) {
    assert.ok(PUBLIC_PROPERTY_COLUMNS.includes(column), `${column} must remain public`)
  }
})

test('publicPropertyColumnList quotes every column and never star', () => {
  const list = publicPropertyColumnList()
  assert.ok(!list.includes('*'), 'a star select is what caused the leak')
  assert.equal(list.split(', ').length, PUBLIC_PROPERTY_COLUMNS.length)
  for (const column of PUBLIC_PROPERTY_COLUMNS) assert.ok(list.includes(`"${column}"`), `${column} missing`)
})

test('SQLite runs the predicate exactly as intended', () => {
  const db = fixtureDb()
  const rows = db.prepare(`SELECT slug FROM properties WHERE ${PUBLIC_PROPERTY_PREDICATE}`).all()
  assert.deepEqual(rows.map((row) => row.slug), ['visible', 'null-hidden'])
  db.close()
})

test('the predicate is not accidentally case-insensitive in the unsafe direction', () => {
  // SQLite `=` on TEXT is case-sensitive, so 'published' is treated as
  // unpublished. That fails closed; the test pins the behaviour so nobody
  // "fixes" it into a lowercase match that admits a row the operator meant to
  // keep off the site.
  const db = fixtureDb()
  const rows = db.prepare(`SELECT slug FROM properties WHERE ${PUBLIC_PROPERTY_PREDICATE}`).all()
  assert.ok(!rows.some((row) => row.slug === 'lowercase'))
  db.close()
})

test('a select built from the allowlist parses against the real DDL', () => {
  const db = fixtureDb()
  const row = db.prepare(`SELECT ${publicPropertyColumnList()} FROM properties WHERE slug = ?`).get('visible')
  assert.equal(row.slug, 'visible')
  for (const column of ADMIN_ONLY_PROPERTY_COLUMNS) assert.ok(!(column in row), `${column} came back`)
  db.close()
})

test('the public error body carries no message', () => {
  assert.deepEqual(publicQueryError(), { error: 'query_failed' })
})

test('the public property handlers use the allowlist and the predicate', () => {
  const list = INDEX_TS.slice(INDEX_TS.indexOf('async function listProperties('))
  const body = list.slice(0, list.indexOf('\n}\n', list.indexOf('async function listProperties(')))
  assert.ok(body.includes('publicPropertyColumnList()'), 'listProperties must select the allowlist')
  assert.ok(body.includes('PUBLIC_PROPERTY_PREDICATE'), 'listProperties must filter rows')
  assert.ok(!body.includes('SELECT * FROM properties'), 'listProperties is back to SELECT *')

  const detail = INDEX_TS.slice(INDEX_TS.indexOf('async function getPropertyDetail('))
  const detailBody = detail.slice(0, detail.indexOf('\n}\n'))
  assert.ok(detailBody.includes('publicPropertyColumnList()'), 'getPropertyDetail must select the allowlist')
  assert.ok(detailBody.includes('PUBLIC_PROPERTY_PREDICATE'), 'a Draft or hidden slug must not resolve')
})

test('no public handler interpolates a thrown message any more', () => {
  for (const fn of ['listProperties', 'getPropertyDetail', 'listExperiences', 'listBlogPosts', 'getBlogPostBySlug', 'listRows', 'listSeoSettings']) {
    const start = INDEX_TS.indexOf(`async function ${fn}(`)
    assert.ok(start >= 0, `${fn} disappeared`)
    const body = INDEX_TS.slice(start, INDEX_TS.indexOf('\n}\n', start))
    assert.ok(!body.includes('error.message'), `${fn} leaks the thrown message`)
  }
  const router = INDEX_TS.slice(INDEX_TS.lastIndexOf("return json({ error: 'not_found' }, 404, headers)"))
  assert.ok(!router.includes("error: 'internal_error', message"), 'the router catch-all must not echo internals')
})

test('/api/tables is admin-gated and reports no D1 detail', () => {
  const start = INDEX_TS.indexOf('async function handleAdminTables(')
  assert.ok(start >= 0, 'handleAdminTables is missing')
  const body = INDEX_TS.slice(start, INDEX_TS.indexOf('\n}\n', start))
  assert.ok(body.includes('requireAdminUser(context)'), 'table counts must need an admin session')
  assert.ok(!body.includes('error.message'), 'a failing table must not name itself')
  assert.ok(INDEX_TS.includes("'/api/tables' && request.method === 'GET') return await handleAdminTables(context)"))
})

test('the admin property route exists, is gated and keeps every column', () => {
  const start = INDEX_TS.indexOf('async function handleAdminProperties(')
  assert.ok(start >= 0, 'handleAdminProperties is missing')
  const body = INDEX_TS.slice(start, INDEX_TS.indexOf('\n}\n', start))
  assert.ok(body.includes('requireAdminUser(context)'), 'the full-column read must need an admin session')
  assert.ok(body.includes('SELECT * FROM properties'), 'the manager still needs drafts, hidden rows and owner columns')
  assert.ok(body.includes('withPropertyRelations'), 'images must come back on the same shape as the public route')
  assert.ok(INDEX_TS.includes("'/admin/properties' && request.method === 'GET') return await handleAdminProperties(context)"))
})

test('the dead unguarded property-by-slug helper is gone', () => {
  assert.ok(!/\nasync function getBySlug\(/.test(INDEX_TS), 'getBySlug reappeared: it was SELECT * with no gate')
})

test('the admin SPA reads properties from the admin route', () => {
  const start = ADMIN_CLIENT.indexOf('export function fetchAdminProperties')
  assert.ok(start >= 0)
  const body = ADMIN_CLIENT.slice(start, ADMIN_CLIENT.indexOf('\n}', start))
  assert.ok(body.includes("'/admin/properties"), 'fetchAdminProperties must not use the public view')
  assert.ok(!body.includes("'/api/properties"), 'fetchAdminProperties still points at the public view')
  assert.ok(body.includes('include=images'), 'the manager needs property_images')
})
