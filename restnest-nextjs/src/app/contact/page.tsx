import ContactForm from './contact-form'
import { getPageMetadata } from '@/lib/seo'

export async function generateMetadata() {
  return getPageMetadata('/contact', {
    title: 'Contact Us | RestNest Luxury Rentals',
    description:
      'Get in touch with RestNest. Book your luxury vacation rental in British Columbia or inquire about our properties and services.',
    keywords:
      'contact RestNest, book luxury rental, RestNest contact, vacation rental inquiry',
    image: '/contact-hero.avif',
  })
}

export default function ContactPage() {
  return <ContactForm />
}
