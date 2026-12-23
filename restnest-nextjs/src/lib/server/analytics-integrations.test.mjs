import test from 'node:test'
import assert from 'node:assert/strict'
import { integrationStatus, syncProvider } from './analytics-integrations.ts'

const KEYS = [
  'GOOGLE_SERVICE_ACCOUNT_JSON',
  'GA4_PROPERTY_ID',
  'GSC_SITE_URL',
  'META_PIXEL_ID',
  'META_ACCESS_TOKEN',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
]

function withoutCredentials() {
  const saved = {}
  for (const key of KEYS) {
    saved[key] = process.env[key]
    delete process.env[key]
  }
  return () => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
}

test('missing credentials report not_configured and never fabricate metrics', async () => {
  const restore = withoutCredentials()
  try {
    const status = integrationStatus()
    assert.deepEqual(status, {
      first_party: 'not_configured',
      ga4: 'not_configured',
      gsc: 'not_configured',
      meta: 'not_configured',
    })

    for (const provider of ['ga4', 'gsc', 'meta']) {
      const result = await syncProvider(provider)
      assert.equal(result.status, 'skipped')
      assert.deepEqual(result.metrics, [])
      assert.ok(result.detail.reason.includes('missing'))
    }
  } finally {
    restore()
  }
})
