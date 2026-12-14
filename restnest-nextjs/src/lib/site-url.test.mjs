import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const appRoot = join(here, '..', '..')
const read = (relative) => readFileSync(join(appRoot, relative), 'utf8')
const require = createRequire(import.meta.url)

const {
  PRODUCTION_SITE_URL,
  SITE_URL,
  normalizeSiteUrl,
  siteUrlFromEnv,
} = require('./site-url.js')

// The value these tests stand in for. It is the origin the staging preview is actually
// served from (nginx :8443, Cloudflare-proxied) and the one scripts/deploy-preview.sh
// exports, so a test that passes on a value no build uses would prove nothing.
const STAGING = 'https://staging.restnest.ca:8443'

test('the production default is the literal this replaces', () => {
  assert.equal(PRODUCTION_SITE_URL, 'https://restnest.ca')
})

test('an unset, empty or blank override keeps the production default', () => {
  for (const value of [undefined, null, '', '   ', '\t\n']) {
    assert.equal(normalizeSiteUrl(value), PRODUCTION_SITE_URL, JSON.stringify(value))
  }
})

test('a malformed override is refused rather than trusted', () => {
  // Each of these would either throw in `new URL(SITE_URL)` inside layout.tsx or put an
  // origin on the page that nobody chose.
  const refused = [
    'restnest.ca', // no scheme: new URL accepts it and yields href: null
    'https://',
    'ftp://restnest.ca',
    'javascript:alert(1)',
    'https://restnest.ca,a=b', // a list is a misconfiguration
    'https://*.restnest.ca',
    'https://rest nest.ca',
    'https://restnest.ca/%s',
    42,
    {},
  ]
  for (const value of refused) {
    assert.equal(normalizeSiteUrl(value), PRODUCTION_SITE_URL, JSON.stringify(value))
  }
})

test('a valid override survives, port included', () => {
  // The port is load-bearing: staging.restnest.ca on :443 is the admin SPA origin, whose
  // history fallback answers an asset path with the shell at 200 text/html -- a 200 that is
  // not the asset. Dropping the port would make the og:image probe pass and mean nothing.
  assert.equal(normalizeSiteUrl(STAGING), STAGING)
  assert.equal(normalizeSiteUrl('https://restnest.ca'), PRODUCTION_SITE_URL)
  assert.equal(normalizeSiteUrl('http://127.0.0.1:3001'), 'http://127.0.0.1:3001')
})

test('surrounding whitespace is trimmed and trailing slashes removed', () => {
  assert.equal(normalizeSiteUrl(`  ${STAGING}  `), STAGING)
  assert.equal(normalizeSiteUrl(`${STAGING}//`), STAGING)
})

test('siteUrlFromEnv reads only NEXT_PUBLIC_SITE_URL', () => {
  assert.equal(siteUrlFromEnv({}), PRODUCTION_SITE_URL)
  assert.equal(siteUrlFromEnv({ NEXT_PUBLIC_SITE_URL: undefined }), PRODUCTION_SITE_URL)
  assert.equal(siteUrlFromEnv({ NEXT_PUBLIC_SITE_URL: STAGING }), STAGING)
  assert.equal(siteUrlFromEnv({ SITE_URL: STAGING }), PRODUCTION_SITE_URL)
})

test('the exported SITE_URL is the default when no override is set', () => {
  // Conditional on purpose: a build environment that does set the variable must not fail
  // this suite, and the assertion above already covers the resolution rule.
  if (process.env.NEXT_PUBLIC_SITE_URL === undefined) {
    assert.equal(SITE_URL, PRODUCTION_SITE_URL)
  }
})

test('the env reference is a literal so Next inlining survives bundling', () => {
  // Next substitutes `process.env.NEXT_PUBLIC_*` by text. A value reached through a variable
  // does not survive, which is the rule src/lib/media-hosts.js records for the same reason.
  const source = read('src/lib/site-url.js')
  assert.match(source, /process\.env\.NEXT_PUBLIC_SITE_URL/)
})

test('no reader keeps its own copy of the production origin', () => {
  // This is the regression gate. seo.ts and sitemap.ts each held the literal, and the duplicate
  // in sitemap.ts is why the fix had to touch two files rather than one. layout.tsx held eight
  // more -- og:url, two og images, canonical, both schema blocks' url, the logo and the
  // SearchAction template -- while already importing SITE_URL for `metadataBase`, so a staging
  // build published a head whose metadataBase was one origin and the rest another. `robots.ts`
  // joined the list on 2026-12-14: it kept its own copy after `sitemap.ts` moved, so staging
  // served a staging sitemap and a robots.txt pointing crawlers at the production one.
  for (const file of ['src/lib/seo.ts', 'src/app/sitemap.ts', 'src/app/layout.tsx', 'src/app/robots.ts']) {
    const source = read(file)
    assert.ok(
      !source.includes('https://restnest.ca'),
      `${file} hard-codes the production origin again`
    )
    assert.ok(
      source.includes('SITE_URL'),
      `${file} must resolve the origin from src/lib/site-url.js`
    )
  }
  // A relative image path needs no import: toAbsoluteUrl resolves it against SITE_URL. What it
  // must not do is carry its own absolute origin, which is what made /management's og:image
  // point a staging preview at the apex.
  const management = read('src/app/management/page.tsx')
  assert.ok(
    !management.includes('https://restnest.ca'),
    'src/app/management/page.tsx hard-codes the production origin again'
  )
  assert.match(
    management,
    /image: '\/restnest-pool-twilight\.webp'/,
    '/management must fall back to a path relative to SITE_URL, not an absolute origin'
  )
})

test('robots.ts derives its sitemap line from SITE_URL rather than quoting an origin', () => {
  // The scan above proves the literal is absent; this proves the replacement is the real thing.
  // Without it a rewrite to any other absolute string -- a hardcoded second origin, or a value
  // read from a runtime env var that a prerendered route never sees -- would still pass.
  // /robots.txt is prerendered (`○ /robots.txt` in the build route table), so the value is baked
  // at build time and survives every later data fix.
  const source = read('src/app/robots.ts')
  assert.match(
    source,
    /sitemap: `\$\{SITE_URL\}\/sitemap\.xml`/,
    'the sitemap entry must be built from SITE_URL'
  )
  assert.ok(
    !/['"`]https?:\/\/[^'"`]*sitemap\.xml['"`]/.test(source),
    'the sitemap URL must not be a quoted absolute literal'
  )
})

test('canonical is resolved against SITE_URL rather than emitted from the row verbatim', () => {
  // buildMetadataFromSEO is the only place a stored canonical_url can reach the document, and it
  // feeds one value to both `alternates.canonical` and `openGraph.url`. The line used to be
  // `seo?.canonical_url || ...`, so a row holding an absolute URL went out untouched -- and all 47
  // staging rows held the production apex, measured over GET /api/seo-settings on 2026-12-13
  // (47 absolute, 0 relative, 0 null), which is why a preview build pointed search engines at the
  // live site. This is a structural assertion because seo.ts is TypeScript and no suite here runs
  // a TypeScript loader: the three regexes below are the whole contract, and each one is proved to
  // fail by a mutated copy rather than assumed to.
  const source = read('src/lib/seo.ts')
  assert.match(
    source,
    /const canonical = toAbsoluteUrl\(seo\?\.canonical_url\)\s*\|\|/,
    'seo.ts must resolve canonical through toAbsoluteUrl instead of using the column raw'
  )
  assert.match(source, /alternates: \{\s*canonical,/, 'alternates.canonical must keep the resolved value')
  assert.match(source, /url: canonical,/, 'og:url must keep the same resolved value as canonical')
})

test('the canonical_url migration is staging-only, reversible and dry-runnable', () => {
  // The script writes 47 rows of shared staging data, so its safety properties are worth gating on
  // rather than re-reading each time. It must refuse a database whose name is not staging, must
  // build a rollback from the rows as read, and must be able to print its statements without
  // applying them.
  const script = readFileSync(join(appRoot, '..', 'scripts', 'update-seo-canonical-urls.sh'), 'utf8')
  assert.match(script, /refusing to write/, 'it must refuse a database that is not staging')
  assert.match(script, /ROLLBACK_SQL/, 'it must build a rollback from the rows as read')
  assert.match(script, /DRY_RUN/, 'it must be able to print the statements without applying them')
  assert.match(script, /CLOUDFLARE_API_TOKEN/, 'it must take the token from the environment or a prompt')
  assert.ok(
    !script.includes('/root/scratch/.cf-token'),
    'the token must never be read from a stored file'
  )
  // The UPDATE sets updated_at alongside canonical_url, so both reads must select it. The first
  // apply read back only three columns and the timestamp half of the statement went unobserved --
  // a read-back that omits a column the write touches cannot fail, it can only be silent.
  const readBacks = script.match(/SELECT id, page_path, canonical_url, updated_at FROM seo_settings/g) || []
  assert.equal(readBacks.length, 2, 'both the before-read and the read-back must select updated_at')
  assert.match(script, /expected_stamps/, 'the read-back must compare updated_at with what was written')
  assert.match(script, /timestamp written/, 'the read-back must report the timestamp check, not skip it')
})

test('seo.ts re-exports SITE_URL so its existing importers keep working', () => {
  // layout.tsx imports { SITE_URL } from '@/lib/seo'; the re-export is what keeps that
  // binding alive while the value itself moves.
  const source = read('src/lib/seo.ts')
  assert.match(source, /import \{ SITE_URL \} from '@\/lib\/site-url'/)
  assert.match(source, /export \{ SITE_URL \}/)
})

test('the preview deploy script sets the override and refuses a malformed one', () => {
  const script = readFileSync(join(appRoot, '..', 'scripts', 'deploy-preview.sh'), 'utf8')
  assert.match(script, /NEXT_PUBLIC_SITE_URL=/, 'the script must resolve the value')
  assert.match(script, /export NEXT_PUBLIC_SITE_URL/, 'the script must export it before the build')
  assert.match(script, /exit 1/, 'the script must refuse a malformed value rather than build with it')
})