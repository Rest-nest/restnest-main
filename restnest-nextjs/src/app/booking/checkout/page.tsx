import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import CheckoutPayment from '@/components/CheckoutPayment'
import { checkoutOrigin } from '@/lib/checkout/config'
import { checkoutProperty } from '@/lib/checkout/property'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Staging checkout | RestNest', robots: { index: false, follow: false } }

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ property?: string }> }) {
  const origin = checkoutOrigin()
  const requestHeaders = await headers()
  if (!origin || requestHeaders.get('host') !== new URL(origin).host) notFound()
  const { property: propertyId = 'mock-coastal-retreat' } = await searchParams
  const property = await checkoutProperty(propertyId).catch(() => null)
  if (!property) notFound()
  return <main className="min-h-screen bg-white"><CheckoutPayment key={property.id} propertyId={property.id} propertyTitle={property.title} propertyImageUrl={property.coverImageUrl ?? null} /></main>
}
