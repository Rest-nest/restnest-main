import { createD1Adapter } from './adapter'
import { PUBLIC_TABLES } from './tables'

function corsHeaders(request: Request, env: Env): HeadersInit {
  const origin = request.headers.get('Origin')
  if (!env.ALLOWED_ORIGIN || !origin || origin !== env.ALLOWED_ORIGIN) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  }
}

function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function boundedInt(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return json({ ok: true }, 204, headers)
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, headers)

    const url = new URL(request.url)
    if (url.pathname === '/health') {
      return json({
        ok: Boolean(env.DB),
        service: 'restnest-staging-api',
        environment: env.ENVIRONMENT ?? 'unset',
      }, env.DB ? 200 : 503, headers)
    }

    if (!env.DB) return json({ error: 'd1_binding_missing' }, 503, headers)
    const db = createD1Adapter(env.DB)

    if (url.pathname === '/api/tables') {
      const tables: Record<string, number | { error: string }> = {}
      for (const table of PUBLIC_TABLES) {
        try {
          const rows = await db.all<{ count: number }>(`SELECT COUNT(*) AS count FROM "${table}"`)
          tables[table] = rows[0]?.count ?? 0
        } catch (error) {
          tables[table] = { error: error instanceof Error ? error.message : 'query failed' }
        }
      }
      return json({ tables }, 200, headers)
    }

    if (url.pathname === '/api/properties') {
      const limit = boundedInt(url.searchParams.get('limit'), 20, 1, 100)
      const offset = boundedInt(url.searchParams.get('offset'), 0, 0, 1_000_000)
      try {
        const rows = await db.all<Record<string, unknown>>(
          'SELECT * FROM "properties" LIMIT ? OFFSET ?',
          [limit, offset],
        )
        return json({ rows, limit, offset }, 200, headers)
      } catch (error) {
        return json({ error: 'query_failed', message: error instanceof Error ? error.message : String(error) }, 500, headers)
      }
    }

    return json({ error: 'not_found' }, 404, headers)
  },
}
