import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { guestGuideStore, guestPortalStore } from '@/lib/guest-portal/store'
import { getBookingForGuestInvite } from '@/lib/guest-portal/hostaway'
import { guestInvitationsEnabled, sendInquiryEmail, sendManualGuestInvitation } from '@/lib/guest-portal/email'
import { guestBookingLink, inquiryInvitations } from '@/lib/guest-portal/inquiry-invitations'
import { allowAttempt, noStoreHeaders } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'

function cors(request: NextRequest) {
  const origin = request.headers.get('origin')
  const allowed = ['https://admin.restnest.ca', ...(process.env.ADMIN_DASHBOARD_ORIGINS ?? '').split(',').map(value => value.trim())]
  if (!origin || !allowed.includes(origin)) return null
  return {
    ...noStoreHeaders(),
    Vary: 'Origin',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  }
}

export function OPTIONS(request: NextRequest) {
  const headers = cors(request)
  return headers ? new NextResponse(null, { status: 204, headers }) : new NextResponse(null, { status: 403 })
}

async function handle(request: NextRequest) {
  const headers = cors(request)
  if (!headers) return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 })
  const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers })
  try {
    const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) return respond({ error: 'Sign in as an administrator.' }, 401)
    const admin = guestGuideStore()
    const { data: auth, error: authError } = await admin.auth.getUser(token)
    if (authError || !auth.user) return respond({ error: 'Sign in as an administrator.' }, 401)
    const { data: role, error: roleError } = await admin.from('admin_user_roles').select('role')
      .eq('user_id', auth.user.id).maybeSingle()
    if (roleError) throw roleError
    if (!role || !['admin', 'super_admin'].includes(role.role)) return respond({ error: 'Admin access required.' }, 403)

    const number = request.nextUrl.searchParams.get('reservation') ?? ''
    if (!/^[1-9]\d{0,11}$/.test(number)) return respond({ error: 'Invalid reservation number.' }, 400)
    const booking = await getBookingForGuestInvite(number)
    if (!booking) {
      return respond({ error: 'This booking must be an eligible Inquiry, New, Modified, or Confirmed reservation in Hostaway with a valid guest email.' }, 409)
    }
    const { email, kind } = booking
    const isInquiry = kind === 'inquiry'
    const url = guestBookingLink(number, isInquiry)
    const invitations = isInquiry ? inquiryInvitations() : guestPortalStore().from('guest_stay_invitations')
    const { data, error } = await invitations.select('last_sent_at').eq('reservation_id', number).eq('guest_email', email).maybeSingle()
    if (error) throw error
    const details = { email, number, kind, active: !isInquiry || Boolean(data), lastSentAt: data?.last_sent_at ?? null, emailEnabled: guestInvitationsEnabled(), url }
    if (request.method === 'GET') return respond(details)

    const body = await request.json().catch(() => null)
    if (!body || !['send', 'copy'].includes(body.action) || body.email !== email) {
      return respond({ error: 'The guest email may have changed. Reopen the invitation and check the recipient.' }, 409)
    }
    if (body.kind !== kind && !(isInquiry && body.kind === undefined)) {
      return respond({ error: 'The booking status changed. Reopen the invitation to check the updated guest link.' }, 409)
    }
    if (body.action === 'send' && !details.emailEnabled) return respond({ error: 'Invitation email is unavailable. You can copy the link and share it directly.' }, 503)
    if (body.action === 'send' && !await allowAttempt(`inquiry-invite:${number}`, 5, '1 hour')) {
      return respond({ error: 'Too many invitations for this booking. Try again later.' }, 429)
    }

    if (isInquiry) {
      const { error: activationError } = await invitations.upsert(
        { reservation_id: number, guest_email: email }, { onConflict: 'reservation_id,guest_email', ignoreDuplicates: true },
      )
      if (activationError) throw activationError
    }
    if (body.action === 'copy') return respond({ ...details, active: true })

    const sentAt = new Date()
    if (details.lastSentAt && sentAt.getTime() - Date.parse(details.lastSentAt) < 300_000) {
      return respond({ ...details, active: true, recentlySent: true })
    }
    const recipient = createHash('sha256').update(email).digest('hex')
    const key = `${kind}-invite/${number}/${recipient}/${Math.floor(sentAt.getTime() / 300_000)}`
    if (isInquiry) await sendInquiryEmail(email, number, url, key)
    else await sendManualGuestInvitation(email, number, url, key)
    const { error: updateError } = await invitations.upsert(
      { reservation_id: number, guest_email: email, last_sent_at: sentAt.toISOString() },
      { onConflict: 'reservation_id,guest_email' },
    )
    if (updateError) throw updateError
    return respond({ ...details, active: true, lastSentAt: sentAt.toISOString() })
  } catch {
    console.error('Hostaway guest invitation could not be completed')
    return respond({ error: 'Could not complete this invitation. Try again, or copy and share the guest link.' }, 503)
  }
}

export const GET = handle
export const POST = handle
