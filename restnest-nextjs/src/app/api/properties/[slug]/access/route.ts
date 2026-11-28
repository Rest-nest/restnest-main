import { NextRequest, NextResponse } from 'next/server'
import {
  allowPropertyAccessAttempt,
  newPropertyAccessToken,
  PROPERTY_ACCESS_LIFETIME_SECONDS,
  propertyAccessCookieName,
  propertyAccessStore,
  propertyAccessTokenHash,
} from '@/lib/property-access'

export const runtime = 'nodejs'

interface RouteContext {
  params: Promise<{ slug: string }>
}
const noStoreHeaders = (): HeadersInit => ({ 'Cache-Control': 'no-store', 'Pragma': 'no-cache' })

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (!origin || !host) return false

  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function clientIp(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403, headers: noStoreHeaders() })
  }

  const { slug } = await params
  let password = ''

  try {
    const body = await request.json()
    password = String(body.password ?? '')
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: noStoreHeaders() })
  }

  if (!slug || password.length < 1 || password.length > 200) {
    return NextResponse.json({ error: 'Enter the listing password.' }, { status: 400, headers: noStoreHeaders() })
  }

  try {
    if (!await allowPropertyAccessAttempt(`property:${slug}:${clientIp(request)}`)) {
      return NextResponse.json(
        { error: 'Too many attempts. Please try again in a few minutes.' },
        { status: 429, headers: noStoreHeaders() }
      )
    }

    const store = propertyAccessStore()
    const { data, error } = await store.rpc('verify_property_password', {
      property_slug: slug,
      submitted_password: password,
    })
    if (error) throw error

    const result = Array.isArray(data) ? data[0] : data
    if (!result?.property_id || result.is_valid !== true) {
      return NextResponse.json({ error: 'The password is incorrect.' }, { status: 401, headers: noStoreHeaders() })
    }

    const token = newPropertyAccessToken()
    const expiresAt = new Date(Date.now() + PROPERTY_ACCESS_LIFETIME_SECONDS * 1000).toISOString()
    await store.from('property_access_sessions').delete().lt('expires_at', new Date().toISOString())
    const { error: sessionError } = await store.from('property_access_sessions').insert({
      token_hash: propertyAccessTokenHash(token),
      property_id: result.property_id,
      expires_at: expiresAt,
    })
    if (sessionError) throw sessionError

    const response = NextResponse.json({ success: true }, { headers: noStoreHeaders() })
    response.cookies.set(propertyAccessCookieName(result.property_id), token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: `/properties/${slug}`,
      maxAge: PROPERTY_ACCESS_LIFETIME_SECONDS,
    })
    return response
  } catch {
    console.error('Property password verification failed')
    return NextResponse.json(
      { error: 'Access verification is temporarily unavailable.' },
      { status: 503, headers: noStoreHeaders() }
    )
  }
}
