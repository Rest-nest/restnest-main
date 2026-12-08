import { NextRequest, NextResponse } from 'next/server'
import { getGuestCharges, getListingFeeSettings, getVerifiedReservation } from '@/lib/guest-portal/hostaway'
import { guestChargeDate, isCancelledGuestCharge } from '@/lib/guest-portal/payment-activity'
import { guestSession, noStoreHeaders } from '@/lib/guest-portal/security'
import { normalizeFinancials } from '@/lib/checkout/financials'
import { directCardCheckoutOrigin, inquiryCardCheckoutOrigin } from '@/lib/checkout/config'
import { directBalanceContext } from '@/lib/checkout/direct-card'
import { hasOpenHostawayCharge } from '@/lib/checkout/hostaway-payment-state'
import { guestGuideStore } from '@/lib/guest-portal/store'
import type { Attempt } from '@/lib/checkout/domain'
import { inquiryDatesAreOpen, inquiryLocalDate, inquiryPaymentTerms } from '@/lib/guest-portal/inquiry-payment-terms'
import { inquiryFinalizationExists } from '@/lib/guest-portal/inquiry-invitations'

export const runtime = 'nodejs'

const currencyCode = (value: string | null | undefined, fallback = 'CAD'): string =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value) ? value : fallback

const labelFromCode = (value: string): string => value
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/^\w/, letter => letter.toUpperCase())

export async function GET(request: NextRequest) {
  try {
    const session = await guestSession(request)
    if (!session) return NextResponse.json({ error: 'Sign in to view payments.' }, { status: 401, headers: noStoreHeaders() })
    const reservation = await getVerifiedReservation(session.reservationId, session.email, true, true)
    if (!reservation) return NextResponse.json({ error: 'This booking is no longer available.' }, { status: 403, headers: noStoreHeaders() })
    if (reservation.status !== 'inquiry' && process.env.GUEST_PORTAL_PAYMENTS_ENABLED !== 'true') {
      return NextResponse.json({ error: 'Payments are not available yet.' }, { status: 404, headers: noStoreHeaders() })
    }
    const currency = currencyCode(reservation.currency)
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
    const directEnabled = Boolean(directCardCheckoutOrigin()) && /^[1-9]\d{0,11}$/.test(String(reservation.id))
      && Number(reservation.channelId) === 2000 && reservation.currency === 'CAD'
    const inquiry = reservation.status === 'inquiry'
    const inquiryOrigin = inquiry ? inquiryCardCheckoutOrigin() : null
    const [chargeResult, feeResult, directResult, finalization] = await Promise.allSettled([
      getGuestCharges(String(reservation.id)),
      reservation.status !== 'inquiry' && reservation.listingMapId ? getListingFeeSettings(reservation.listingMapId) : Promise.resolve([]),
      directEnabled && reservation.status !== 'inquiry' ? directBalanceContext(Number(reservation.id), session.email) : Promise.resolve(null),
      inquiry && /^[1-9]\d{0,11}$/.test(session.reservationId) ? inquiryFinalizationExists(session.reservationId, !inquiryOrigin) : Promise.resolve(false),
    ])
    if (chargeResult.status === 'fulfilled') {
      const records = chargeResult.value
      charges = records.flatMap(charge => {
        const amount = charge.amount
        const status = charge.status?.trim() || 'unknown'
        if (typeof amount !== 'number' || !Number.isFinite(amount) || isCancelledGuestCharge(status)) return []
        return [{
          id: charge.id,
          type: charge.type ?? 'charge',
          title: charge.title?.trim() || 'Reservation payment',
          amount,
          currency: currencyCode(charge.currency, currency),
          paymentMethod: charge.paymentMethod?.trim() || 'Not specified',
          status,
          date: guestChargeDate(status, charge.chargeDate, charge.scheduledDate),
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
    const financials = normalizeFinancials(reservation, chargeResult.status === 'fulfilled' ? chargeResult.value : null)
    const today = inquiryLocalDate()
    const inquiryExpired = inquiry && !inquiryDatesAreOpen(reservation, today)
    const inquiryFinalizationPending = inquiry && finalization.status === 'fulfilled' && finalization.value
    if (inquiry && (inquiryExpired || inquiryFinalizationPending || finalization.status === 'rejected')) paymentUrl = null
    const inquiryCardAvailable = Boolean(inquiryOrigin && request.headers.get('host') === new URL(inquiryOrigin).host
      && finalization.status === 'fulfilled' && !inquiryFinalizationPending && chargeResult.status === 'fulfilled'
      && inquiryPaymentTerms(reservation, chargeResult.value, today))
    const dueToday = reservation.status === 'inquiry' ? charges.filter(charge =>
      charge.type === 'charge' && charge.currency === currency && charge.amount > 0 && charge.date?.slice(0, 10) === today
      && ['awaiting', 'scheduled', 'upcoming', 'due', 'unpaid'].includes(charge.status.toLowerCase()),
    ) : []
    const direct = directResult.status === 'fulfilled' ? directResult.value : null
    let balanceDueDate = direct?.dueDate ?? undefined
    let priceBreakdown = (reservation.financeField ?? []).flatMap(field => {
      const amount = field.total ?? field.value
      const title = field.name?.trim()
      if (!title || /^(total|totalPrice|remainingBalance|paid|balance)$/i.test(title) || typeof amount !== 'number' || !Number.isFinite(amount)) return []
      return [{ title: labelFromCode(title), amount, currency }]
    })
    if (String(reservation.id).startsWith('RN-STG-')) {
      // Saved quote components retain the actual test accommodation, taxes and fees.
      priceBreakdown = []
      const { data, error } = await guestGuideStore().from('staging_checkout_attempts').select('attempt')
        .eq('reservation_number', String(reservation.id)).eq('guest_email', session.email).maybeSingle()
      if (!error) {
        const attempt = data?.attempt as Attempt | undefined
        balanceDueDate = attempt?.quote.balanceDueDate
        priceBreakdown = attempt?.quote?.components.map(item => ({ title: item.title, amount: item.cents / 100, currency })) ?? []
      }
    }
    return NextResponse.json({
      payment: {
        ...financials,
        currency,
        paymentUrl,
        inquiryCardAvailable,
        inquiryFinalizationPending,
        inquiryExpired,
        directBalancePending: Boolean(direct?.pending),
        directBalanceAvailable: Boolean(direct) && !direct?.pending && (financials.balance ?? 0) >= 0.5 && chargesAvailable
          && ['new', 'modified', 'confirmed'].includes(String(reservation.status).toLowerCase())
          && !charges.some(hasOpenHostawayCharge),
        balanceDueDate,
        ...(dueToday.length ? { inquiryDueToday: dueToday.reduce((cents, charge) => cents + Math.round(charge.amount * 100), 0) / 100 } : {}),
        charges,
        chargesAvailable,
        bookingFees,
        priceBreakdown,
        addOns,
        addOnsAvailable,
        rentalAgreementStatus: reservation.status === 'inquiry' ? null : reservation.reservationAgreement ?? null,
        rentalAgreementUrl: reservation.status === 'inquiry' ? null : rentalAgreementUrl,
      },
    }, { headers: noStoreHeaders() })
  } catch {
    console.error('Guest payment summary lookup failed')
    return NextResponse.json({ error: 'Payment details are temporarily unavailable.' }, { status: 503, headers: noStoreHeaders() })
  }
}
