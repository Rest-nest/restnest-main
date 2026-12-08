import type { Metadata } from 'next'
import { checkoutMode } from '@/lib/checkout/config'
import GuestPortal from './GuestPortal'

export const metadata: Metadata = {
  title: 'Your stay | RestNest',
  description: 'Access your RestNest reservation securely.',
  robots: { index: false, follow: false },
}

export default async function GuestPage({ searchParams }: { searchParams: Promise<{ email?: string; reservation?: string; returnTo?: string; view?: string }> }) {
  const { email = '', reservation = '', returnTo, view } = await searchParams
  const checkoutReturn = checkoutMode() === 'staging' && typeof returnTo === 'string'
    && /^\/booking\/checkout\?property=[a-f0-9-]{36}$/i.test(returnTo) ? returnTo : undefined
  const openOffer = view === 'offer' && /^[1-9]\d{0,11}$/.test(reservation)
  return <GuestPortal initialEmail={email} initialReservation={reservation} returnTo={checkoutReturn} openOffer={openOffer} openPayments={view === 'payments'} />
}
