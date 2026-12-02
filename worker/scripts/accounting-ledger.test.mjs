import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { ledgerDescription, ledgerSyncStatements } from '../src/ledger.mjs'

function createDb() {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE accounting_invoices (
      id TEXT PRIMARY KEY,
      type TEXT,
      owner_id TEXT,
      house_id TEXT,
      house_name TEXT,
      vendor TEXT,
      description TEXT,
      date TEXT,
      amount NUMERIC
    );
    CREATE TABLE accounting_expenses (
      id TEXT PRIMARY KEY,
      created_at TEXT,
      updated_at TEXT,
      invoice_id TEXT UNIQUE,
      owner_id TEXT,
      house_id TEXT,
      house_name TEXT,
      description TEXT NOT NULL,
      date TEXT NOT NULL,
      amount NUMERIC NOT NULL
    );
  `)
  return db
}

function apply(db, statements) {
  for (const statement of statements) {
    db.prepare(statement.sql).run(...statement.params)
  }
}

function expenseRows(db, invoiceId) {
  return db.prepare('SELECT * FROM accounting_expenses WHERE invoice_id = ?').all(invoiceId)
    .map((row) => ({ ...row }))
}

test('ledgerDescription joins vendor and description with an em dash', () => {
  assert.equal(ledgerDescription('Blue wave', 'hottub maintenance'), 'Blue wave — hottub maintenance')
  assert.equal(ledgerDescription('  ', 'only description'), 'only description')
  assert.equal(ledgerDescription(null, undefined), '')
})

test('owner invoice insert creates exactly one ledger expense', () => {
  const db = createDb()
  apply(db, ledgerSyncStatements({
    id: 'inv-1', type: 'owner', owner_id: 'owner-1', house_id: null, house_name: null,
    vendor: 'Vendor', description: 'Work', date: '2026-12-01', amount: 100,
  }, { id: 'exp-1', now: '2026-12-01T00:00:00.000Z' }))

  const rows = expenseRows(db, 'inv-1')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, 'exp-1')
  assert.equal(rows[0].owner_id, 'owner-1')
  assert.equal(rows[0].description, 'Vendor — Work')
  assert.equal(rows[0].amount, 100)
})

test('owner invoice update upserts the same ledger row instead of duplicating', () => {
  const db = createDb()
  const base = {
    id: 'inv-1', type: 'owner', owner_id: 'owner-1', house_id: null, house_name: null,
    vendor: 'Vendor', description: 'Work', date: '2026-12-01', amount: 100,
  }
  apply(db, ledgerSyncStatements(base, { id: 'exp-1', now: '2026-12-01T00:00:00.000Z' }))
  apply(db, ledgerSyncStatements({ ...base, amount: 250.75, description: 'Updated' }, { id: 'exp-2', now: '2026-12-02T00:00:00.000Z' }))

  const rows = expenseRows(db, 'inv-1')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, 'exp-1')
  assert.equal(rows[0].amount, 250.75)
  assert.equal(rows[0].description, 'Vendor — Updated')
})

test('business invoice and owner removal delete the ledger row', () => {
  const db = createDb()
  apply(db, ledgerSyncStatements({
    id: 'inv-1', type: 'owner', owner_id: 'owner-1', house_id: null, house_name: null,
    vendor: 'Vendor', description: 'Work', date: '2026-12-01', amount: 100,
  }, { id: 'exp-1' }))
  assert.equal(expenseRows(db, 'inv-1').length, 1)

  apply(db, ledgerSyncStatements({
    id: 'inv-1', type: 'business', owner_id: 'owner-1', house_id: null, house_name: null,
    vendor: 'Vendor', description: 'Work', date: '2026-12-01', amount: 100,
  }))
  assert.equal(expenseRows(db, 'inv-1').length, 0)

  apply(db, ledgerSyncStatements({
    id: 'inv-2', type: 'owner', owner_id: 'owner-1', house_id: null, house_name: null,
    vendor: 'Vendor', description: 'Work', date: '2026-12-01', amount: 100,
  }, { id: 'exp-2' }))
  apply(db, ledgerSyncStatements({
    id: 'inv-2', type: 'owner', owner_id: null, house_id: null, house_name: null,
    vendor: 'Vendor', description: 'Work', date: '2026-12-01', amount: 100,
  }))
  assert.equal(expenseRows(db, 'inv-2').length, 0)
})
