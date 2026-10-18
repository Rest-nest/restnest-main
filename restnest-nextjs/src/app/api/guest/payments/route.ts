import { NextRequest, NextResponse } from 'next/server'
import { getGuestCharges, getListingFeeSettings, getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'

export const runtime = 'nodejs'

const currencyCode = (value: string | null | undefined, fallback = 'CAD'): string =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : fallback

const labelFromCode = (value: string): string => value
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/^\w/, letter => letter.toUpperCase())

export async function GET(request: NextRequest) {
  if (process.env.GUEST_PORTAL_PAYMENTS_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Payments are not available yet.' }, { status: 404, headers: noStoreHeaders() })
  }
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view payments.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getVerifiedReservation(session.reservationId, session.email, true, true)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    const currency = currencyCode(reservation.currency)
    const total = typeof reservation.totalPrice === 'number' && Number.isFinite(reservation.totalPrice) && reservation.totalPrice >= 0 ? reservation.totalPrice : null
    const balance = typeof reservation.remainingBalance === 'number' && Number.isFinite(reservation.remainingBalance) && reservation.remainingBalance >= 0 ? reservation.remainingBalance : null
    let paymentUrl: string | null = null
    if (reservation.guestPortalUrl) {
      try {
        const url = new URL(reservation.guestPortalUrl)
        if (url.protocol === 'https:' && url.hostname === 'guest-portal.hostaway.com') paymentUrl = url.toString()
      } catch { /* Ignore malformed or unexpected external links. */ }
    }
    let rentalAgreementUrl: string | null = null
    if (reservation.rentalAgreementFileUrl) {
      try {
        const url = new URL(reservation.rentalAgreementFileUrl)
        if (url.protocol === 'https:') rentalAgreementUrl = url.toString()
      } catch { /* Ignore malformed agreement links. */ }
    }
    let chargesAvailable = true
    let charges: Array<{ id: number; type: string; title: string; amount: number; currency: string; paymentMethod: string; status: string; date: string | null }> = []
    const [chargeResult, feeResult] = await Promise.allSettled([
      getGuestCharges(String(reservation.id)),
      reservation.listingMapId ? getListingFeeSettings(reservation.listingMapId) : Promise.resolve([]),
    ])
    if (chargeResult.status === 'fulfilled') {
      const records = chargeResult.value
      charges = records.flatMap(charge => {
        const amount = charge.amount
        if (typeof amount !== 'number' || !Number.isFinite(amount)) return []
        return [{
          id: charge.id,
          type: charge.type ?? 'charge',
          title: charge.title?.trim() || 'Reservation payment',
          amount,
          currency: currencyCode(charge.currency, currency),
          paymentMethod: charge.paymentMethod?.trim() || 'Not specified',
          status: charge.status?.trim() || 'unknown',
          date: charge.chargeDate ?? charge.scheduledDate ?? null,
        }]
      })
    } else {
      chargesAvailable = false
      console.error('Hostaway guest charges could not be loaded')
    }
    const bookingFees = (reservation.reservationFees ?? []).flatMap((fee, index) => {
      const amount = fee.total ?? fee.amount ?? fee.value
      if (typeof amount !== 'number' || !Number.isFinite(amount)) return []
      return [{
        id: fee.id ?? index,
        title: fee.title?.trim() || fee.name?.trim() || labelFromCode(fee.feeType?.trim() || fee.type?.trim() || 'Booking fee'),
        amount,
        currency: currencyCode(fee.currency, currency),
      }]
    })
    const addOnsAvailable = feeResult.status === 'fulfilled'
    const addOns = feeResult.status === 'fulfilled' ? feeResult.value.flatMap(fee => {
      const mandatory = fee.isMandatory === 1 || fee.isMandatory === true
      const visibleInGuestPortal = fee.appearsIn?.some(location => ['guestPortalPayment', 'guestPortalConfirmed', 'guestStay'].includes(location)) === true
      if (mandatory || !visibleInGuestPortal || typeof fee.amount !== 'number' || !Number.isFinite(fee.amount) || fee.amount < 0) return []
      return [{
        id: fee.id,
        title: fee.feeTitle?.trim() || labelFromCode(fee.feeType?.trim() || 'Optional add-on'),
        description: fee.feeDescription?.trim() || null,
        amount: fee.amount,
        amountType: fee.amountType?.trim() || null,
        appliedPer: fee.feeAppliedPer?.trim() ? labelFromCode(fee.feeAppliedPer.trim()) : null,
        quantitySelectable: fee.isQuantitySelectable === 1 || fee.isQuantitySelectable === true,
        currency,
      }]
    }) : []
    if (feeResult.status === 'rejected') console.error('Hostaway listing fee settings could not be loaded')
    return NextResponse.json({
      payment: {
        currency,
        total,
        balance,
        paid: total != null && balance != null ? Math.max(0, total - balance) : null,
        paymentUrl,
        charges,
        chargesAvailable,
        bookingFees,
        addOns,
        addOnsAvailable,
        rentalAgreementStatus: reservation.reservationAgreement ?? null,
        rentalAgreementUrl,
      },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest payment summary lookup failed')
    return NextResponse.json({ error: 'Payment details are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
