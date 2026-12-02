import 'server-only'
import { guestPortalStore } from '@/lib/guest-portal/store'
import { readHostawayCheckoutCharges, readHostawayCheckoutReservation } from './hostaway'
import { hostawayTransferState } from './hostaway-payment-state'
import { liveCreditLimit } from './hostaway-credit'
import type { Quote } from './domain'

export async function availableTransferRewards(quote: Quote, verifiedEmail: string | null, bookingEmail: string) {
  if (!verifiedEmail) return { status: 'sign_in' as const }
  if (verifiedEmail !== bookingEmail) return { status: 'different_email' as const }
  const db = guestPortalStore()
  const { data: account, error: accountError } = await db.from('guest_accounts').select('id').eq('email', verifiedEmail).maybeSingle()
  if (accountError) throw accountError
  if (!account) return { status: 'available' as const, balance: 0, maxPoints: 0 }
  const { data: wallet, error } = await db.from('guest_reward_wallets').select('balance').eq('account_id', account.id).maybeSingle()
  if (error) throw error
  const balance = Number(wallet?.balance ?? 0)
  return { status: 'available' as const, balance, maxPoints: liveCreditLimit(quote, balance) }
}

export async function settleTransferCredit(reservationId: number, state: ReturnType<typeof hostawayTransferState>) {
  const outcome = state === 'paid' || state === 'deposit_paid' ? 'redeemed' : state === 'cancelled' ? 'released' : null
  if (!outcome) return
  const { error } = await guestPortalStore().rpc('settle_hostaway_transfer_credit', { p_reservation_id: reservationId, p_outcome: outcome })
  if (error) throw error
}

export async function reconcileTransferCredit(reservationId: number) {
  const { data, error } = await guestPortalStore().from('hostaway_checkout_handoffs')
    .select('listing_id,total_cents,payment_expected_cents').eq('reservation_id', reservationId)
    .eq('reward_state', 'held').not('submitted_at', 'is', null).maybeSingle()
  if (error) throw error
  if (!data) return
  const [booking, charges] = await Promise.all([readHostawayCheckoutReservation(reservationId), readHostawayCheckoutCharges(reservationId)])
  const state = hostawayTransferState(booking ?? {}, charges, {
    reservationId, listingId: Number(data.listing_id), totalCents: Number(data.total_cents), dueCents: Number(data.payment_expected_cents),
  })
  await settleTransferCredit(reservationId, state)
}
