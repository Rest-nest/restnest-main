import { NextRequest, NextResponse } from 'next/server'
import { getHostawayAdminListings } from '@/lib/guest-portal/hostaway'
import { guestGuideStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const defaultAllowedOrigins = new Set([
  'https://admin.restnest.ca',
  'https://admin-staging.95.217.57.161.sslip.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
])

function allowedOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin) return null
  const configured = (process.env.ADMIN_DASHBOARD_ORIGINS ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
  return defaultAllowedOrigins.has(origin) || configured.includes(origin) ? origin : false
}

function responseHeaders(origin: string | null) {
  return {
    'Cache-Control': 'private, no-store, max-age=0',
    'Vary': 'Origin',
    ...(origin ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
    } : {}),
  }
}

export async function OPTIONS(request: NextRequest) {
  const origin = allowedOrigin(request)
  if (origin === false) return new NextResponse(null, { status: 403 })
  return new NextResponse(null, { status: 204, headers: responseHeaders(origin) })
}

export async function GET(request: NextRequest) {
  const origin = allowedOrigin(request)
  if (origin === false) return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 })
  const headers = responseHeaders(origin)

  try {
    const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers })

    const db = guestGuideStore()
    const { data: auth, error: authError } = await db.auth.getUser(token)
    if (authError || !auth.user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers })
    }

    const { data: role, error: roleError } = await db.from('admin_user_roles')
      .select('role')
      .eq('user_id', auth.user.id)
      .maybeSingle()
    if (roleError) throw roleError
    if (!role || !['admin', 'super_admin'].includes(role.role)) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403, headers })
    }

    const listings = await getHostawayAdminListings()
    return NextResponse.json({ listings }, { headers })
  } catch (error) {
    console.error('Admin Hostaway listing lookup failed', error)
    return NextResponse.json(
      { error: 'Hostaway listings are temporarily unavailable.' },
      { status: 503, headers },
    )
  }
}
