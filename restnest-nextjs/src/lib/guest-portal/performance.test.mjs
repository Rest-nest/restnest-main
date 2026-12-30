import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

// Execute the real server helpers with isolated credentials and mocked I/O.
// These tests never contact Hostaway or a database.
function loadModule(file, dependencies = {}, globals = {}) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  vm.runInNewContext(outputText, {
    exports, URLSearchParams, ...globals,
    require: name => {
      if (name === 'server-only') return {}
      if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`)
      return dependencies[name]
    },
  }, { filename: file })
  return exports
}

const windows = loadModule('./access-window.ts')
function hostaway(fetch) {
  return loadModule('./hostaway.ts', {
    './access-window': windows,
    './booking-identity': {}, './policy': {}, './store': {}, './inquiry-invitations': {},
  }, {
    fetch,
    process: { env: { HOSTAWAY_CLIENT_ID: 'isolated-test', HOSTAWAY_CLIENT_SECRET: 'isolated-test' } },
  })
}

test('concurrent Hostaway reads share token acquisition and reuse the valid token', async () => {
  let requests = 0
  let release
  const pending = new Promise(resolve => { release = resolve })
  const api = hostaway(async () => {
    requests += 1
    await pending
    return { ok: true, json: async () => ({ access_token: 'test-token', expires_in: 3600 }) }
  })
  const tokens = [api.hostawayAccessToken(), api.hostawayAccessToken(), api.hostawayAccessToken()]
  assert.equal(requests, 1)
  release()
  assert.deepEqual(await Promise.all(tokens), ['test-token', 'test-token', 'test-token'])
  assert.equal(await api.hostawayAccessToken(), 'test-token')
  assert.equal(requests, 1)
})

test('failed token acquisition is cleared so a later request can retry', async () => {
  let requests = 0
  const api = hostaway(async () => {
    requests += 1
    return { ok: requests > 1, json: async () => ({ access_token: 'retry-token' }) }
  })
  await assert.rejects(api.hostawayAccessToken(), /authentication failed/)
  assert.equal(await api.hostawayAccessToken(), 'retry-token')
  assert.equal(requests, 2)
})

test('a request-scoped listing snapshot avoids refetching without weakening release windows', async () => {
  const api = hostaway(() => { throw new Error('Listing was fetched again') })
  const content = loadModule('./content-window.ts', {
    './access-window': windows,
    './hostaway': { ...api, getListingArrivalHour: () => { throw new Error('Arrival hour was fetched again') } },
  })
  const reservation = { listingMapId: 123, arrivalDate: '2026-11-12', departureDate: '2026-11-14' }
  const listing = { checkInTimeStart: 16, checkOutTime: 10 }
  const release = await content.bookingContentAvailableAt(reservation, 24, listing)
  assert.equal(release.toISOString(), '2026-11-11T23:00:00.000Z')
  assert.equal(await content.bookingSensitiveContentIsAvailable(reservation, 24, new Date('2026-11-11T22:59:59Z'), listing), false)
  assert.equal(await content.bookingSensitiveContentIsAvailable(reservation, 24, release, listing), true)
  assert.equal(await content.bookingSensitiveContentIsAvailable(reservation, 24, new Date('2026-11-14T17:00:00Z'), listing), false)
  assert.equal(await content.bookingSensitiveContentIsAvailable(reservation, 24, release, { checkInTimeStart: null, checkOutTime: null }), false)
  assert.equal(await content.bookingContentAvailableAt({ ...reservation, checkInTime: 25 }, 24, listing), null)
  assert.equal(await api.reservationCheckoutAt({ ...reservation, checkOutTime: 25 }, listing), null)
  assert.equal(await api.reservationCheckoutAt({ ...reservation, isDatesUnspecified: 1 }, listing), null)
})
