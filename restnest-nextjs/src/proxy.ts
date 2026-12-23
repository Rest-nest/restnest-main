import { NextRequest, NextResponse } from 'next/server'

/**
 * CORS for admin-only endpoints (Next.js 16 `proxy` convention). The Vite
 * admin UI runs on a different origin and sends the signed-in user's Supabase
 * access token as a Bearer token. No cookies are used and credentials are not
 * allowed. Origins are explicit; an unlisted origin receives no CORS headers.
 */
const DEFAULT_ORIGINS = ['https://admin.restnest.ca']

function allowedOrigins(): string[] {
  const configured = (process.env.ADMIN_API_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  return [...new Set([...DEFAULT_ORIGINS, ...configured])]
}

function isAllowed(origin: string): boolean {
  if (allowedOrigins().includes(origin)) return true
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
}

function corsHeaders(origin: string | null): Record<string, string> | null {
  if (!origin || !isAllowed(origin)) return null
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  }
}

export function proxy(request: NextRequest) {
  const origin = request.headers.get('origin')

  if (request.method === 'OPTIONS') {
    const headers = corsHeaders(origin)
    if (!headers) return new NextResponse(null, { status: 403 })
    return new NextResponse(null, { status: 204, headers })
  }

  const headers = corsHeaders(origin)
  if (!headers) return NextResponse.next()

  const response = NextResponse.next()
  for (const [key, value] of Object.entries(headers)) {
    response.headers.set(key, value)
  }
  return response
}

export const config = {
  matcher: ['/api/admin/:path*'],
}
