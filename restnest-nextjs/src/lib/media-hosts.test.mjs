import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const srcRoot = join(here, '..')
const appRoot = join(srcRoot, '..')
const read = (absolute) => readFileSync(absolute, 'utf8')

// Stands in for the cookieless origin (docs/security/MEDIA_COOKIELESS_ORIGIN_PLAN.md
// step 8 sets the real one). Declaring it before both requires is the point: the Next
// config and the runtime lists must be built from the same value, and a host that only
// one of them learns about has to fail here instead of in production. On 2026-12-03 a
// new image host reached `GuestImage`'s set but never `remotePatterns`, and every
// remote `<Image>` answered 400 — nothing in the suite noticed.
process.env.NEXT_PUBLIC_MEDIA_HOST = 'https://media-probe.restnest.ca/'

const require = createRequire(import.meta.url)
const {
  LEGACY_MEDIA_HOSTS,
  MEDIA_HOSTS,
  MEDIA_PRECONNECT_HOSTS,
  NON_MEDIA_IMAGE_HOSTS,
  WORKER_MEDIA_HOSTS,
  mediaHostsFromEnv,
  mediaPreconnectHostsFromEnv,
  normalizeMediaHost,
} = require('./media-hosts.js')
const nextConfig = require(join(appRoot, 'next.config.js'))

const remoteHosts = nextConfig.images.remotePatterns.map((pattern) => pattern.hostname)

function walk(directory, out = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name)
    if (entry.isDirectory()) walk(absolute, out)
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(absolute)
  }
  return out
}

test('one media host list feeds next/image, GuestImage and the preconnects', () => {
  for (const host of MEDIA_HOSTS) {
    assert.ok(remoteHosts.includes(host), `remotePatterns is missing ${host}`)
  }
  assert.ok(MEDIA_HOSTS.includes('media-probe.restnest.ca'), 'NEXT_PUBLIC_MEDIA_HOST was ignored')
  assert.ok(remoteHosts.includes('media-probe.restnest.ca'), 'configured host never reached next.config.js')
  assert.ok(MEDIA_PRECONNECT_HOSTS.includes('media-probe.restnest.ca'), 'configured host never reached the preconnects')
  // Both legacy origins stay until step 9 retires them: D1 rows still hold their URLs,
  // and the Worker only rewrites the prefixes it is configured with.
  for (const host of [...LEGACY_MEDIA_HOSTS, ...WORKER_MEDIA_HOSTS]) {
    assert.ok(MEDIA_HOSTS.includes(host), `${host} dropped while it can still appear in a response`)
  }
})

test('entries are bare hostnames, because a scheme or port in remotePatterns silently never matches', () => {
  for (const host of MEDIA_HOSTS) {
    assert.match(host, /^[a-z0-9.-]+$/, `${host} is not a bare hostname`)
  }
  assert.deepEqual([...new Set(MEDIA_HOSTS)], MEDIA_HOSTS, 'duplicate host in the list')
})

test('a host that is not media keeps its own entry, and the third-party one keeps its path limit', () => {
  for (const host of NON_MEDIA_IMAGE_HOSTS) {
    assert.ok(remoteHosts.includes(host), `remotePatterns lost non-media host ${host}`)
  }
  const westside = nextConfig.images.remotePatterns.find((pattern) => pattern.hostname === 'www.visitwestside.com')
  assert.equal(westside.pathname, '/wp-content/uploads/**', 'third-party host must stay path-scoped')
  assert.equal(nextConfig.images.dangerouslyAllowSVG, false, 'SVG optimisation must stay off')
})

test('normalizeMediaHost keeps hostnames and drops everything that is not one', () => {
  assert.equal(normalizeMediaHost('media-staging.restnest.ca'), 'media-staging.restnest.ca')
  assert.equal(normalizeMediaHost('https://MEDIA-Staging.restnest.ca/'), 'media-staging.restnest.ca')
  assert.equal(normalizeMediaHost('https://media-staging.restnest.ca:8443/media/x.jpg'), 'media-staging.restnest.ca')
  assert.equal(normalizeMediaHost('http://user:pass@media-staging.restnest.ca'), 'media-staging.restnest.ca')
  assert.equal(normalizeMediaHost('media-staging.restnest.ca.'), 'media-staging.restnest.ca')
  assert.equal(normalizeMediaHost('  media-staging.restnest.ca  '), 'media-staging.restnest.ca')
  // Refused rather than trusted: these are the shapes that would widen an allowlist.
  for (const junk of ['', '   ', '*', 'https://', 'https://.restnest.ca', 'a b.restnest.ca',
    'https://ok.ca , https://evil.ca', 'ok.ca/*', '<script>.restnest.ca', undefined, null, 42, {}]) {
    assert.equal(normalizeMediaHost(junk), '', `${JSON.stringify(junk)} should not yield a host`)
  }
})

test('unset NEXT_PUBLIC_MEDIA_HOST leaves the lists exactly as they were before the gate', () => {
  const baseline = [...LEGACY_MEDIA_HOSTS, ...WORKER_MEDIA_HOSTS]
  assert.deepEqual(mediaHostsFromEnv({}), baseline)
  assert.deepEqual(mediaPreconnectHostsFromEnv({}), [])
  assert.deepEqual(mediaPreconnectHostsFromEnv({ NEXT_PUBLIC_MEDIA_HOST: '   ' }), [])
  assert.deepEqual(mediaPreconnectHostsFromEnv({ NEXT_PUBLIC_MEDIA_HOST: '*' }), [])
})

test('a configured host that is already listed does not appear twice', () => {
  const [workerHost] = WORKER_MEDIA_HOSTS
  assert.deepEqual(
    mediaHostsFromEnv({ NEXT_PUBLIC_MEDIA_HOST: `https://${workerHost}/media` }),
    [...LEGACY_MEDIA_HOSTS, ...WORKER_MEDIA_HOSTS],
  )
})

test('the module is the only place a media origin is written down', () => {
  // The Worker host wears two hats: it is the API origin (`src/lib/restnest-api.ts:12`)
  // and, until plan step 9 moves the base, today's media host. Naming it where the API
  // origin is legitimately declared is not a media reference. The legacy storage host has
  // no such excuse — RN-S26 *is* that string sitting in executing code — so it is allowed
  // nowhere but here.
  const excused = new Map([
    [join(here, 'media-hosts.js'), [...LEGACY_MEDIA_HOSTS, ...WORKER_MEDIA_HOSTS]],
    [join(here, 'media-hosts.test.mjs'), [...LEGACY_MEDIA_HOSTS, ...WORKER_MEDIA_HOSTS]],
    [join(srcRoot, 'lib/restnest-api.ts'), WORKER_MEDIA_HOSTS],
    [join(srcRoot, 'app/layout.tsx'), WORKER_MEDIA_HOSTS],
    // sw.js runs before any bundler sees it, so it cannot read this module. Its branch
    // is a cache policy for pre-migration URLs, and objects on the media host are already
    // covered by the generic `request.destination === 'image'` rule below it.
    [join(appRoot, 'public/sw.js'), LEGACY_MEDIA_HOSTS],
  ])
  const offenders = []
  for (const file of [...walk(srcRoot), join(appRoot, 'next.config.js'), join(appRoot, 'public/sw.js')]) {
    const text = read(file)
    for (const host of [...LEGACY_MEDIA_HOSTS, ...WORKER_MEDIA_HOSTS]) {
      if (text.includes(host) && !(excused.get(file) || []).includes(host)) {
        offenders.push(`${relative(appRoot, file)} → ${host}`)
      }
    }
  }
  assert.deepEqual(offenders, [], `media origin hard-coded outside src/lib/media-hosts.js:\n  ${offenders.join('\n  ')}`)
})

test('the call sites read from the module instead of re-declaring hosts', () => {
  assert.match(read(join(srcRoot, 'app/guest/GuestImage.tsx')), /\.\.\.MEDIA_HOSTS/)
  const layout = read(join(srcRoot, 'app/layout.tsx'))
  assert.match(layout, /MEDIA_PRECONNECT_HOSTS\.map/)
  assert.ok((layout.match(/rel="preconnect"/g) || []).length >= 3, 'preconnect mapping vanished')
  assert.ok((layout.match(/rel="dns-prefetch"/g) || []).length >= 3, 'dns-prefetch mapping vanished')
})

test('the journey page serves its own bundled photos, not a storage origin', () => {
  const page = read(join(srcRoot, 'app/journey/page.tsx'))
  const client = read(join(srcRoot, 'app/journey/JourneyPageClient.tsx'))
  assert.match(page, /image:\s*'\/assets\/journey-hero\.jpg'/)
  assert.match(client, /src="\/assets\/journey-hero\.jpg"/)
  assert.match(client, /src="\/assets\/journey-cta\.jpg"/)
  assert.equal(client.includes('getSupabaseTransformedImageUrl'), false, 'journey still asks the legacy transform helper')
  for (const asset of ['journey-hero.jpg', 'journey-cta.jpg']) {
    const size = readFileSync(join(appRoot, 'public/assets', asset)).length
    assert.ok(size > 10_000 && size < 1_000_000, `public/assets/${asset} is ${size} bytes`)
  }
})
