import { NextRequest, NextResponse } from 'next/server'
import { hostawayEtransferSettings } from '@/lib/checkout/config'
import { CheckoutError } from '@/lib/checkout/domain'
import { hostawayTransferAmount, resolveHostawayTransfer } from '@/lib/checkout/hostaway-transfer-admin'
import { guestGuideStore } from '@/lib/guest-portal/store'

export const runtime = 'nodejs'
export const maxDuration = 90

function allowedOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  const configured = (process.env.ADMIN_DASHBOARD_ORIGINS ?? '').split(',').map(value => value.trim())
  const allowed = ['https://admin.restnest.ca', ...configured]
  return origin && allowed.includes(origin) ? origin : null
}

function responseHeaders(origin: string) {
  return {
    'Cache-Control': 'private, no-store', Vary: 'Origin',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  }
}

export function OPTIONS(request: NextRequest) {
  const origin = allowedOrigin(request)
  return origin ? new NextResponse(null, { status: 204, headers: responseHeaders(origin) }) : new NextResponse(null, { status: 403 })
}

async function handle(request: NextRequest) {
  const origin = allowedOrigin(request)
  if (!origin) return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 })
  const headers = responseHeaders(origin)
  try {
    const settings = hostawayEtransferSettings()
    if (!settings || request.headers.get('host') !== new URL(settings.origin).host) throw new CheckoutError('Live e-transfer management is unavailable.', 404)
    const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) throw new CheckoutError('Authentication required.', 401)
    const authDb = guestGuideStore()
    const { data: auth, error: authError } = await authDb.auth.getUser(token)
    if (authError || !auth.user) throw new CheckoutError('Authentication required.', 401)
    const { data: role, error: roleError } = await authDb.from('admin_user_roles').select('role').eq('user_id', auth.user.id).maybeSingle()
    if (roleError) throw roleError
    if (!role || !['admin', 'super_admin'].includes(role.role)) throw new CheckoutError('Admin access required.', 403)

    const id = request.nextUrl.searchParams.get('reservation') ?? ''
    if (!/^[1-9]\d{0,11}$/.test(id)) throw new CheckoutError('Invalid reservation.')
    if (request.method === 'GET') return NextResponse.json(await hostawayTransferAmount(Number(id)), { headers })

    const raw = await request.text()
    if (raw.length > 1024) throw new CheckoutError('Request too large.', 413)
    let body: Record<string, unknown>
    try { body = JSON.parse(raw) } catch { throw new CheckoutError('Invalid request.') }
    if (!body || (body.action !== 'received' && body.action !== 'cancelled') || typeof body.dueCents !== 'number'
      || !Number.isSafeInteger(body.dueCents) || body.dueCents < 1) throw new CheckoutError('Invalid transfer action.')
    return NextResponse.json(await resolveHostawayTransfer(Number(id), body.action, body.dueCents, auth.user.id), { headers })
  } catch (error) {
    if (!(error instanceof CheckoutError)) console.error('Admin Hostaway e-transfer operation failed')
    return NextResponse.json({ error: error instanceof CheckoutError ? error.message : 'Check the booking and payment in Hostaway before retrying.' },
      { status: error instanceof CheckoutError ? error.status : 503, headers })
  }
}

export const GET = handle
export const POST = handle
