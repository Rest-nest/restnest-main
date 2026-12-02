import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('./rewards.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
function fixture(reservations, failRpc = false) {
  const calls = []
  const db = {
    from: () => {
      let cursor = null
      const query = {
        select: () => query, eq: () => query, order: () => query, limit: () => query,
        gt: (_, value) => { cursor = value; return query },
        then: resolve => resolve({ data: reservations.map((_, index) => ({ reservation_id: String(index).padStart(5, '0') })).filter(row => cursor == null || row.reservation_id > cursor).slice(0, 100), error: null }),
      }
      return query
    },
    rpc: async (name, args) => { calls.push({ name, ...args }); return { error: failRpc ? new Error('Database unavailable') : null } },
  }
  const exports = {}
  const hostaway = {
    getVerifiedReservation: async id => reservations[Number(id)],
    reservationCheckoutAt: async reservation => reservation.checkout == null ? null : new Date(reservation.checkout),
    eligibleAccommodationAmount: reservation => reservation.eligible,
  }
  vm.runInNewContext(outputText, { exports, Date, require: name => {
    if (name === 'server-only') return {}
    if (name === './hostaway') return hostaway
    if (name === './store') return { guestPortalStore: () => db }
    if (name === './reward-policy') return { earnedPoints: cents => Math.floor(cents * 2 / 100) }
    throw Error(name)
  } })
  return { run: () => exports.reconcileGuestRewards('isolated@example.invalid', 'isolated-account'), calls }
}
const completed = { id: 'isolated-stay', checkout: '2000-01-01T00:00:00Z', remainingBalance: 0, eligible: 140, status: 'new', currency: 'CAD' }
test('completed paid accommodation earns 280 points with the correct account and booking', async () => {
  const f = fixture([completed]); await f.run()
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].target_points, 280)
  assert.equal(f.calls[0].eligible_cents, 14000)
  assert.equal(f.calls[0].booking_id, 'isolated-stay')
  assert.equal(f.calls[0].target_account, 'isolated-account')
})
test('missing checkout, missing accommodation and unverified bookings do not earn', async () => {
  for (const reservation of [{ ...completed, checkout: null }, { ...completed, eligible: null }, null]) {
    const f = fixture([reservation]); await f.run(); assert.equal(f.calls.length, 0)
  }
})
test('unpaid, unknown balance and cancelled completed stays target zero points', async () => {
  for (const changes of [{ remainingBalance: 1 }, { remainingBalance: undefined }, { status: 'cancelled' }]) {
    const f = fixture([{ ...completed, ...changes }]); await f.run(); assert.equal(f.calls[0].target_points, 0)
  }
})
test('repeat sync submits the same total target rather than an additive award', async () => {
  const f = fixture([completed]); await f.run(); await f.run()
  assert.deepEqual(f.calls.map(call => call.target_points), [280, 280])
})
test('ledger failure propagates rather than reporting a successful sync', async () => {
  const f = fixture([completed], true); await assert.rejects(f.run(), /Database unavailable/)
})

test('cancellation reverses an award even without checkout or price metadata', async () => {
  const f = fixture([{ ...completed, status: 'cancelled', checkout: null, eligible: null }])
  await f.run(); assert.equal(f.calls[0].target_points, 0)
})
test('inquiries, non-CAD and rescheduled future stays target zero', async () => {
  for (const changes of [{ status: 'inquiry' }, { currency: 'USD' }, { checkout: '2999-01-01' }]) {
    const f = fixture([{ ...completed, ...changes }]); await f.run(); assert.equal(f.calls[0].target_points, 0)
  }
})
test('all linked bookings are reconciled across multiple pages', async () => {
  const f = fixture(Array.from({ length: 205 }, (_, id) => ({ ...completed, id: String(id) })))
  await f.run(); assert.equal(f.calls.length, 205); assert.equal(f.calls[204].booking_id, '204')
})
