import ManagementPageClient from './ManagementPageClient'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/management', {
    title: 'Luxury Property Management | RestNest',
    description:
      'Professional luxury property management services in BC. RestNest maximizes your rental income while maintaining the highest standards of property care.',
    keywords:
      'property management, luxury rental management, vacation rental management, British Columbia, owner services',
    image:
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1740&q=80',
  })
}

export default function ManagementPage() {
  return <ManagementPageClient />
}
