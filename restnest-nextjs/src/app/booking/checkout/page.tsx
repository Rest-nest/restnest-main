import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import CheckoutPayment from '@/components/CheckoutPayment'
import { checkoutOrigin, hostawayReviewOrigin } from '@/lib/checkout/config'
import { checkoutProperty } from '@/lib/checkout/property'
import LiveCheckout from './LiveCheckout'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Checkout | RestNest', robots: { index: false, follow: false } }

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ property?: string }> }) {
  const requestHeaders = await headers()
  const host = requestHeaders.get('host')
  const liveOrigin = hostawayReviewOrigin()
  const { property: propertyId } = await searchParams
  if (liveOrigin && host === new URL(liveOrigin).host) {
    if (typeof propertyId !== 'string' || !/^[a-z0-9_-]{1,160}$/i.test(propertyId)) notFound()
    return <LiveCheckout key={propertyId} slug={propertyId} />
  }
  const origin = checkoutOrigin()
  if (!origin || requestHeaders.get('host') !== new URL(origin).host) notFound()
  if (propertyId !== undefined && typeof propertyId !== 'string') notFound()
  const property = await checkoutProperty(propertyId ?? 'mock-coastal-retreat').catch(() => null)
  if (!property) notFound()
  return <main className="min-h-screen bg-white"><CheckoutPayment key={property.id} propertyId={property.id} propertyTitle={property.title} propertyImageUrl={property.coverImageUrl ?? null} /></main>
}
