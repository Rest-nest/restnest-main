import OwnersForm from './owners-form'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/owners', {
    title: 'Talk to a RestNest Owner Specialist | Whistler, Kelowna & Vancouver',
    description:
      'Thinking about renting your vacation property? Share your details and a RestNest owner specialist will review your home and follow up — no obligation.',
    keywords:
      'vacation rental management, owner enquiry, property management Whistler, Kelowna, Vancouver, Sunshine Coast, short-term rental agent',
    image: '/restnest-pool-twilight.webp',
  })
}

export default async function OwnersPage({
  searchParams,
}: {
  searchParams: Promise<{ city?: string }>
}) {
  const { city } = await searchParams
  return <OwnersForm initialCity={city} />
}