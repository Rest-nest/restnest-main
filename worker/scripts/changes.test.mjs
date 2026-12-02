import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import {
  CHANGE_TABLES,
  DEFAULT_CHANGE_TABLES,
  changesQuery,
  parseSince,
  resolveChangeTables,
} from '../src/changes.mjs'

test('resolveChangeTables keeps known tables and falls back to defaults', () => {
  assert.deepEqual(resolveChangeTables('properties, bookings,properties'), ['properties', 'bookings'])
  assert.deepEqual(resolveChangeTables('not_a_table'), [...DEFAULT_CHANGE_TABLES])
  assert.deepEqual(resolveChangeTables(null), [...DEFAULT_CHANGE_TABLES])
})

test('parseSince normalizes valid cursors and rejects invalid ones', () => {
  assert.equal(parseSince('2026-12-01T00:00:00.000Z'), '2026-12-01T00:00:00.000Z')
  assert.equal(parseSince('not-a-date'), null)
  assert.equal(parseSince(null, new Date('2026-12-02T00:00:00.000Z')), '2026-12-02T00:00:00.000Z')
})

test('changesQuery only builds queries for allowlisted tables', () => {
  assert.equal(changesQuery('rate_limits', '2026-12-01T00:00:00.000Z', 10), null)
  const query = changesQuery('properties', '2026-12-01T00:00:00.000Z', 10)
  assert.equal(query.table, 'properties')
  assert.match(query.sql, /FROM "properties"/)
  assert.match(query.sql, /julianday\(updated_at\) > julianday\(\?\)/)
})

test('change cursor returns only rows updated after the cursor', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE properties (id TEXT PRIMARY KEY, updated_at TEXT)')
  db.prepare('INSERT INTO properties (id, updated_at) VALUES (?, ?)').run('a', '2026-12-01T00:00:00.000Z')
  db.prepare('INSERT INTO properties (id, updated_at) VALUES (?, ?)').run('b', '2026-12-02T00:00:00.000Z')

  const query = changesQuery('properties', '2026-12-01T12:00:00.000Z', 10)
  const rows = db.prepare(query.sql).all(...query.params).map((row) => ({ ...row }))
  assert.deepEqual(rows, [{ id: 'b', updated_at: '2026-12-02T00:00:00.000Z' }])
})

test('admin_user_roles uses user_id as its change cursor id', () => {
  assert.equal(CHANGE_TABLES.admin_user_roles, 'user_id')
  assert.match(changesQuery('admin_user_roles', '2026-12-01T00:00:00.000Z', 10).sql, /"user_id" AS id/)
})
