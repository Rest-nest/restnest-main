import type { Metadata } from 'next'
import GuestPortal from './GuestPortal'

export const metadata: Metadata = {
  title: 'Your stay | RestNest',
  description: 'Access your RestNest reservation securely.',
  robots: { index: false, follow: false },
}

export default async function GuestPage({ searchParams }: { searchParams: Promise<{ email?: string; reservation?: string }> }) {
  const { email = '', reservation = '' } = await searchParams
  return <GuestPortal initialEmail={email} initialReservation={reservation} />
}
