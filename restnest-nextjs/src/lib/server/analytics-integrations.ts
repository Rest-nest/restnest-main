// Third-party analytics adapters. Every result is stored under a provider-
// labelled dimension so it is never mixed into first-party totals (ADR-003).
// Missing credentials produce an explicit "not_configured" result, never a
// fabricated metric.

import { createSign } from 'node:crypto'

export type AnalyticsProvider = 'ga4' | 'gsc' | 'meta'

export interface ProviderMetric {
  name: string
  value: number
}

export interface SyncResult {
  provider: AnalyticsProvider
  status: 'success' | 'skipped' | 'failed'
  metrics: ProviderMetric[]
  detail: Record<string, unknown>
  error?: string
}

interface ServiceAccount {
  client_email: string
  private_key: string
  token_uri?: string
}

function base64Url(value: string): string {
  return Buffer.from(value).toString('base64url')
}

async function googleAccessToken(serviceAccount: ServiceAccount, scope: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = base64Url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope,
    aud: serviceAccount.token_uri || 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  }))
  const input = `${header}.${payload}`
  const signer = createSign('RSA-SHA256')
  signer.update(input)
  const signature = signer.sign(serviceAccount.private_key, 'base64url')
  const assertion = `${input}.${signature}`

  const response = await fetch(serviceAccount.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  if (!response.ok) throw new Error(`OAuth token request failed (${response.status})`)
  const payloadJson = await response.json()
  if (!payloadJson.access_token) throw new Error('OAuth token response contained no access token')
  return String(payloadJson.access_token)
}

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed.client_email || !parsed.private_key) return null
    return parsed as ServiceAccount
  } catch {
    return null
  }
}

function dateWindow(startDate?: string, endDate?: string): { startDate: string; endDate: string } {
  const today = new Date().toISOString().slice(0, 10)
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return {
    startDate: startDate || yesterday,
    endDate: endDate || today,
  }
}

function skipped(provider: AnalyticsProvider, reason: string): SyncResult {
  return { provider, status: 'skipped', metrics: [], detail: { reason } }
}

async function syncGa4(startDate?: string, endDate?: string): Promise<SyncResult> {
  const serviceAccount = readServiceAccount()
  const propertyId = process.env.GA4_PROPERTY_ID
  if (!serviceAccount || !propertyId) return skipped('ga4', 'GOOGLE_SERVICE_ACCOUNT_JSON or GA4_PROPERTY_ID missing')

  try {
    const token = await googleAccessToken(serviceAccount, 'https://www.googleapis.com/auth/analytics.readonly')
    const window = dateWindow(startDate, endDate)
    const response = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          dateRanges: [window],
          metrics: [{ name: 'sessions' }, { name: 'screenPageViews' }, { name: 'totalUsers' }],
        }),
      }
    )
    if (!response.ok) throw new Error(`GA4 report request failed (${response.status})`)
    const data = await response.json()
    const values: Record<string, number> = {}
    for (const header of data?.metricHeaders || []) {
      const index = data?.metricHeaders?.findIndex((h: { name: string }) => h.name === header.name) ?? -1
      const raw = data?.rows?.[0]?.metricValues?.[index]?.value
      if (typeof raw === 'string' || typeof raw === 'number') values[header.name] = Number(raw)
    }
    return {
      provider: 'ga4',
      status: 'success',
      metrics: Object.entries(values).map(([name, value]) => ({ name, value })),
      detail: window,
    }
  } catch (error) {
    return {
      provider: 'ga4',
      status: 'failed',
      metrics: [],
      detail: {},
      error: error instanceof Error ? error.message : 'Unknown GA4 error',
    }
  }
}

async function syncGsc(startDate?: string, endDate?: string): Promise<SyncResult> {
  const serviceAccount = readServiceAccount()
  const siteUrl = process.env.GSC_SITE_URL
  if (!serviceAccount || !siteUrl) return skipped('gsc', 'GOOGLE_SERVICE_ACCOUNT_JSON or GSC_SITE_URL missing')

  try {
    const token = await googleAccessToken(serviceAccount, 'https://www.googleapis.com/auth/webmasters.readonly')
    const window = dateWindow(startDate, endDate)
    const response = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchanalytics/query`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...window,
          dimensions: ['date'],
          rowLimit: 1000,
        }),
      }
    )
    if (!response.ok) throw new Error(`GSC query failed (${response.status})`)
    const data = await response.json()
    const rows = Array.isArray(data?.rows) ? data.rows : []
    const sum = (key: string) => rows.reduce((total: number, row: { keys?: unknown[]; clicks?: number; impressions?: number }) => {
      const value = row && typeof row === 'object' ? (row as Record<string, unknown>)[key] : 0
      return total + (typeof value === 'number' ? value : 0)
    }, 0)
    return {
      provider: 'gsc',
      status: 'success',
      metrics: [
        { name: 'clicks', value: sum('clicks') },
        { name: 'impressions', value: sum('impressions') },
      ],
      detail: { ...window, rows: rows.length },
    }
  } catch (error) {
    return {
      provider: 'gsc',
      status: 'failed',
      metrics: [],
      detail: {},
      error: error instanceof Error ? error.message : 'Unknown GSC error',
    }
  }
}

async function syncMeta(): Promise<SyncResult> {
  const pixelId = process.env.META_PIXEL_ID
  const accessToken = process.env.META_ACCESS_TOKEN
  if (!pixelId || !accessToken) return skipped('meta', 'META_PIXEL_ID or META_ACCESS_TOKEN missing')

  try {
    const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(pixelId)}?fields=name&access_token=${encodeURIComponent(accessToken)}`
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Meta Graph API check failed (${response.status})`)
    const data = await response.json()
    return {
      provider: 'meta',
      status: 'success',
      metrics: [],
      detail: { verified: true, name: typeof data?.name === 'string' ? data.name : null },
    }
  } catch (error) {
    return {
      provider: 'meta',
      status: 'failed',
      metrics: [],
      detail: {},
      error: error instanceof Error ? error.message : 'Unknown Meta error',
    }
  }
}

export function integrationStatus(): Record<AnalyticsProvider | 'first_party', 'configured' | 'not_configured'> {
  const serviceAccount = readServiceAccount()
  return {
    first_party: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
      ? 'configured'
      : 'not_configured',
    ga4: serviceAccount && process.env.GA4_PROPERTY_ID ? 'configured' : 'not_configured',
    gsc: serviceAccount && process.env.GSC_SITE_URL ? 'configured' : 'not_configured',
    meta: process.env.META_PIXEL_ID && process.env.META_ACCESS_TOKEN ? 'configured' : 'not_configured',
  }
}

export async function syncProvider(
  provider: AnalyticsProvider,
  startDate?: string,
  endDate?: string
): Promise<SyncResult> {
  if (provider === 'ga4') return syncGa4(startDate, endDate)
  if (provider === 'gsc') return syncGsc(startDate, endDate)
  return syncMeta()
}
