import { getExperienceBySlug, getAllExperiences } from '@/app/actions'
import { notFound } from 'next/navigation'
import ClientExperienceDetail from './ClientExperienceDetail'
import { getEntityMetadata } from '@/lib/seo'

export const revalidate = 60

interface ExperiencePageProps {
  params: Promise<{ slug: string }>
}

// Generate metadata for SEO
export async function generateMetadata({ params }: ExperiencePageProps) {
  const { slug } = await params
  const experience = await getExperienceBySlug(slug)

  if (!experience) {
    return {
      title: 'Experience Not Found | RestNest',
    }
  }

  const defaultDescription = experience.short_description || `Luxury experience: ${experience.title}. Discover exceptional experiences in British Columbia.`
  const defaultImage = experience.featured_image_url || '/hero.avif'

  return getEntityMetadata('experience', experience.id, {
    title: `${experience.title} | RestNest Luxury Experiences`,
    description: defaultDescription,
    keywords: `${experience.title}, luxury experience, ${experience.category || 'experience'}, ${experience.season || 'all season'}, British Columbia`,
    path: `/experiences/${experience.slug}`,
    type: 'article',
    image: defaultImage,
  })
}

// Generate static params for all experiences at build time
export async function generateStaticParams() {
  const supabase = await import('@/lib/supabase-server').then(m => m.createServerClient())
  const { data: experiences } = await supabase
    .from('experiences')
    .select('slug')
    .eq('status', 'Published')

  return experiences?.map((experience) => ({
    slug: experience.slug,
  })) || []
}

export default async function ExperiencePage({ params }: ExperiencePageProps) {
  const { slug } = await params
  const experience = await getExperienceBySlug(slug)
  const allExperiences = await getAllExperiences()

  if (!experience) {
    notFound()
  }

  // Get related experiences (same category)
  const relatedExperiences = allExperiences
    .filter(exp => exp.id !== experience.id && exp.category === experience.category && exp.status === 'Published')
    .slice(0, 3)

  return <ClientExperienceDetail experience={experience} relatedExperiences={relatedExperiences} />
}
