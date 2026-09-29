import { timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'

/**
 * On-demand revalidation.
 *
 * The admin dashboard calls this after a property is reordered, saved or deleted
 * so the change shows on the website right away instead of waiting for the
 * 60-second ISR window (pages still refresh on their own if this is never called).
 *
 *   POST /api/revalidate
 *   headers: x-revalidate-secret: <REVALIDATE_SECRET>
 *   body:    { "paths": ["/", "/properties", "/properties/<slug>"] }   (optional)
 *
 * Env: REVALIDATE_SECRET (required), REVALIDATE_ALLOWED_ORIGINS (optional, comma-separated).
 */

const DEFAULT_PATHS = ['/', '/properties']
const DEFAULT_ALLOWED_ORIGINS = ['https://admin.restnest.ca']
const MAX_PATHS = 20
// Plain site paths only: letters, digits, dashes, slashes — no query strings or traversal
const SAFE_PATH = /^\/[a-z0-9\-/]*$/i
// Ignore repeat requests for the same path inside this window (per server process)
const MIN_INTERVAL_MS = 2000
const lastRevalidatedAt = new Map<string, number>()

function getAllowedOrigins(): string[] {
  const fromEnv = process.env.REVALIDATE_ALLOWED_ORIGINS
  if (!fromEnv) return DEFAULT_ALLOWED_ORIGINS
  return fromEnv.split(',').map((origin) => origin.trim()).filter(Boolean)
}

function isOriginAllowed(origin: string | null): boolean {
  if (!origin) return true // same-origin or server-to-server calls send no Origin header
  if (getAllowedOrigins().includes(origin)) return true
  // Local admin dashboard during development; the secret is still required
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
}

function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin || !isOriginAllowed(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-revalidate-secret',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function secretMatches(provided: string | null): boolean {
  const expected = process.env.REVALIDATE_SECRET
  if (!expected || !provided) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function readRequestedPaths(request: NextRequest): Promise<string[]> {
  try {
    const body = await request.json()
    if (Array.isArray(body?.paths) && body.paths.length > 0) {
      return body.paths.filter((p: unknown): p is string => typeof p === 'string')
    }
  } catch {
    // No or invalid JSON body → fall back to the default paths
  }
  return DEFAULT_PATHS
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get('origin')) })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!isOriginAllowed(origin)) {
    return NextResponse.json({ error: 'Origin not allowed' }, { status: 403 })
  }
  const headers = corsHeaders(origin)

  if (!process.env.REVALIDATE_SECRET) {
    return NextResponse.json({ error: 'REVALIDATE_SECRET is not configured on the server' }, { status: 503, headers })
  }
  if (!secretMatches(request.headers.get('x-revalidate-secret'))) {
    return NextResponse.json({ error: 'Invalid secret' }, { status: 401, headers })
  }

  const requested = await readRequestedPaths(request)
  const paths = [...new Set(requested.filter((p) => SAFE_PATH.test(p)))].slice(0, MAX_PATHS)
  if (paths.length === 0) {
    return NextResponse.json({ error: 'No valid paths' }, { status: 400, headers })
  }

  const now = Date.now()
  const revalidated: string[] = []
  const skipped: string[] = []
  for (const path of paths) {
    if (now - (lastRevalidatedAt.get(path) ?? 0) < MIN_INTERVAL_MS) {
      skipped.push(path)
      continue
    }
    revalidatePath(path)
    lastRevalidatedAt.set(path, now)
    revalidated.push(path)
  }

  return NextResponse.json({ revalidated, skipped, at: new Date(now).toISOString() }, { headers })
}
