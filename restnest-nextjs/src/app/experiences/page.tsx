import { getAllExperiences } from '@/app/actions'
import Link from 'next/link'
import Image from '@/components/OptimizedImage'
import ClientExperiencesPage from './ClientExperiencesPage'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/experiences', {
    title: 'Experiences | RestNest Luxury Rentals',
    description:
      'Discover unique local experiences and activities in British Columbia. From outdoor adventures to cultural tours, create unforgettable memories.',
    keywords:
      'BC experiences, local activities, Kelowna tours, Whistler adventures, Vancouver attractions, things to do in British Columbia',
    image: '/hero.avif',
  })
}

export default async function ExperiencesPage() {
  const experiences = await getAllExperiences()

  // Remove duplicates by slug
  const uniqueExperiences: (typeof experiences)[number][] = []
  const slugs = new Set<string>()

  experiences.forEach(exp => {
    if (!slugs.has(exp.slug)) {
      slugs.add(exp.slug)
      uniqueExperiences.push(exp)
    }
  })

  return <ClientExperiencesPage experiences={uniqueExperiences} />
}
