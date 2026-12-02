import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSchemaDDL,
  buildSeedSQL,
  mapType,
  quoteIdent,
  sqlLiteral,
  tableLoadOrder,
} from './generate-sqlite.mjs'

test('mapType converts PostgreSQL types to SQLite-compatible types', () => {
  assert.equal(mapType({ data_type: 'uuid' }), 'TEXT')
  assert.equal(mapType({ data_type: 'jsonb' }), 'TEXT')
  assert.equal(mapType({ data_type: 'timestamp with time zone' }), 'TEXT')
  assert.equal(mapType({ data_type: 'bigint' }), 'INTEGER')
  assert.equal(mapType({ data_type: 'boolean' }), 'INTEGER')
  assert.equal(mapType({ data_type: 'ARRAY', udt_name: '_text' }), 'TEXT')
})

test('quoteIdent and sqlLiteral escape identifiers and values', () => {
  assert.equal(quoteIdent('we"ird'), '"we""ird"')
  assert.equal(sqlLiteral("O'Brien"), "'O''Brien'")
  assert.equal(sqlLiteral(true), '1')
  assert.equal(sqlLiteral({ a: 1 }), "'{\"a\":1}'")
  assert.equal(sqlLiteral(null), 'NULL')
})

test('tableLoadOrder puts users first and dependencies before dependents', () => {
  const constraints = [
    {
      schema_name: 'public',
      table_name: 'bookings',
      contype: 'f',
      definition: 'FOREIGN KEY (guest_id) REFERENCES guests(id) ON DELETE CASCADE',
    },
    {
      schema_name: 'public',
      table_name: 'guests',
      contype: 'f',
      definition: 'FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
    },
  ]
  const order = tableLoadOrder(constraints, ['bookings', 'guests', 'properties'])
  assert.equal(order[0], 'users')
  assert.ok(order.indexOf('users') < order.indexOf('guests'))
  assert.ok(order.indexOf('guests') < order.indexOf('bookings'))
  assert.ok(order.includes('properties'))
})

test('buildSchemaDDL remaps auth.users and omits row data', () => {
  const columns = [
    { table_schema: 'public', table_name: 'guests', column_name: 'id', data_type: 'uuid', is_nullable: 'NO' },
    { table_schema: 'public', table_name: 'guests', column_name: 'owner_id', data_type: 'uuid', is_nullable: 'YES' },
    { table_schema: 'auth', table_name: 'users', column_name: 'id', data_type: 'uuid', is_nullable: 'NO' },
    { table_schema: 'auth', table_name: 'users', column_name: 'email', data_type: 'character varying', is_nullable: 'NO' },
    { table_schema: 'auth', table_name: 'users', column_name: 'encrypted_password', data_type: 'character varying', is_nullable: 'NO' },
  ]
  const constraints = [
    { schema_name: 'public', table_name: 'guests', contype: 'p', definition: 'PRIMARY KEY (id)' },
    { schema_name: 'public', table_name: 'guests', contype: 'f', definition: 'FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE' },
  ]
  const ddl = buildSchemaDDL({ columns, constraints, indexes: [], tableNames: ['guests'] })
  assert.match(ddl, /CREATE TABLE IF NOT EXISTS "users"/)
  assert.match(ddl, /PRIMARY KEY \("id"\)/)
  assert.match(ddl, /REFERENCES "users" \("id"\) ON DELETE CASCADE/)
  assert.doesNotMatch(ddl, /encrypted_password/)
  assert.doesNotMatch(ddl, /INSERT INTO/)
})

test('buildSeedSQL emits ordered inserts and no unrelated tables', () => {
  const sql = buildSeedSQL({
    rowsByTable: {
      users: [{ id: 'u1', email: 'a@example.test' }],
      guests: [{ id: 'g1', owner_id: 'u1', notes: "O'Brien" }],
      empty: [],
    },
    columnsByTable: {
      users: ['id', 'email'],
      guests: ['id', 'owner_id', 'notes'],
    },
    order: ['users', 'guests', 'empty'],
  })
  assert.equal(sql.rows, 2)
  assert.match(sql.sql, /INSERT INTO "users" \("id", "email"\) VALUES \('u1', 'a@example\.test'\);/)
  assert.match(sql.sql, /'O''Brien'/)
  assert.doesNotMatch(sql.sql, /INSERT INTO "empty"/)
  assert.doesNotMatch(sql.sql, /BEGIN TRANSACTION|COMMIT;/)
})
