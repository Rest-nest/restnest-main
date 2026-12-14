import { getPropertyBySlug, getFeaturedProperties, getAllProperties } from '@/app/actions'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Image from '@/components/OptimizedImage'
import PropertyGallery from '@/components/PropertyGallery'
import PropertyBookingForm from '@/components/PropertyBookingForm'
import PropertyDetailTabs from '@/components/PropertyDetailTabs'
import { getLocationDetails, type PropertyImageCategoryConfig } from '@/lib/supabase-server'
import { getSupabaseTransformedImageUrl } from '@/lib/image-url'
import { getEntityMetadata } from '@/lib/seo'
// AGENTS.md §5 requires canonical, sitemap and robots URLs to be centralized and
// environment-aware. The VacationRental JSON-LD `url` below held its own copy of the
// production origin while `layout.tsx`'s Organization and WebSite blocks resolved theirs from
// this module, so a staging property page published three `url` values in one document and two
// of them disagreed — measured on /properties/chateau-okanagan on 2026-12-14:
// `"url":"https://staging.restnest.ca:8443"` twice, then the production apex for the
// VacationRental. Unlike the two `metadata.ts` files in #112, this one *is* live: the page is
// `force-dynamic`, so it renders on every request and the value was never build-time only.
import { SITE_URL } from '@/lib/site-url'
import { cookies } from 'next/headers'
import PropertyPasswordGate from './PropertyPasswordGate'
import { hasPropertyAccess, propertyAccessCookieName } from '@/lib/property-access'
import AmenityCategoryIcon from './AmenityCategoryIcon'

interface PropertyPageProps {
  params: Promise<{ slug: string }>
}

// Property access depends on a per-visitor HTTP-only cookie and the latest
// password-protection state in Supabase. This page must run on every request;
// pre-rendering it would bypass the access check with a cached public page.
export const dynamic = 'force-dynamic'
export const revalidate = 0

const getCardImageUrl = (property: {
  featured_image_url?: string | null
  property_images?: Array<{ image_url: string; order_index?: number; is_featured?: boolean | null }>
}) => {
  if (property.property_images?.length) {
    const featuredImage = property.property_images.find((image) => image.is_featured && image.image_url)
    if (featuredImage?.image_url) {
      return featuredImage.image_url
    }

    const firstOrderedImage = [...property.property_images]
      .filter((image) => image.image_url)
      .sort((a, b) => (a.order_index ?? 9999) - (b.order_index ?? 9999))[0]

    if (firstOrderedImage?.image_url) {
      return firstOrderedImage.image_url
    }
  }

  return property.featured_image_url || ''
}

const slugifyCategory = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'uncategorized'

const titleCaseCategory = (value: string) =>
  value
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

// Generate metadata for SEO
export async function generateMetadata({ params }: PropertyPageProps) {
  const { slug } = await params
  const property = await getPropertyBySlug(slug)

  if (!property) {
    return {
      title: 'Property Not Found | RestNest',
    }
  }

  if (property.is_password_protected) {
    return {
      title: 'Private Property | RestNest',
      description: 'This RestNest property is available by invitation.',
      robots: { index: false, follow: false },
    }
  }

  const locationName = getLocationDetails(property.location).name

  const priceDisplay = property.price_type === 'inquire'
    ? 'Contact for pricing'
    : `From $${property.price_per_night?.toLocaleString('en-US')} per night`

  const priceType = property.price_type === 'month' ? 'month' : 'night'

  return getEntityMetadata('property', property.id, {
    title: `${property.title} | RestNest Luxury Rentals`,
    description: `Luxury rental property in ${locationName}. ${property.max_guests} guests, ${property.bedrooms} bedrooms, ${property.bathrooms} bathrooms. ${property.price_type === 'inquire' ? 'Contact us for pricing' : `From ${priceDisplay} per ${priceType}`}.`,
    keywords: `${property.title}, luxury rental, ${locationName}, vacation rental, ${property.bedrooms} bedroom, British Columbia`,
    path: `/properties/${property.slug}`,
    image: property.featured_image_url,
  })
}

// Generate static params for all properties at build time
export async function generateStaticParams() {
  const properties = await getAllProperties()
  return properties.map((property) => ({ slug: property.slug }))
}

export default async function PropertyPage({ params }: PropertyPageProps) {
  const { slug } = await params
  const property = await getPropertyBySlug(slug)

  if (!property) {
    notFound()
  }

  if (property.is_password_protected) {
    const cookieStore = await cookies()
    const token = cookieStore.get(propertyAccessCookieName(property.id))?.value
    let accessGranted = false

    try {
      accessGranted = await hasPropertyAccess(property.id, token)
    } catch {
      console.error('Property access session lookup failed')
    }

    if (!accessGranted) {
      return (
        <PropertyPasswordGate
          slug={property.slug}
          title={property.title}
          location={getLocationDetails(property.location).name}
          imageUrl={getCardImageUrl(property)}
        />
      )
    }
  }

  const relatedProperties = await getFeaturedProperties(3)

  const locationDetails = getLocationDetails(property.location)
  const locationName = locationDetails.name

  const priceDisplay = property.price_type === 'inquire'
    ? 'Inquire'
    : `$${property.price_per_night?.toLocaleString('en-US') || 0}`
  const googleMapsApiKey =
    process.env.NEXT_PUBLIC_GOOGLE_MAP_API || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ''

  type Amenity = NonNullable<NonNullable<typeof property.property_amenities>[number]["amenities"]>
  const amenityGroups = new Map<string, Amenity[]>()
  for (const { amenities } of property.property_amenities || []) {
    if (!amenities) continue
    const category = amenities.category?.trim() || 'Other amenities'
    const group = amenityGroups.get(category)
    if (group) group.push(amenities)
    else amenityGroups.set(category, [amenities])
  }

  const sortedPropertyImages = [...(property.property_images || [])].sort(
    (a, b) => {
      const orderDiff = (a.order_index ?? 9999) - (b.order_index ?? 9999)
      if (orderDiff !== 0) return orderDiff
      return String(a.id).localeCompare(String(b.id))
    }
  )

  const galleryImages = (
    sortedPropertyImages.length > 0
      ? sortedPropertyImages
      : property.featured_image_url
        ? [{ id: 'featured', image_url: property.featured_image_url, alt_text: property.title }]
        : []
  ).filter((image, index, array) =>
    array.findIndex((candidate) => candidate.image_url === image.image_url) === index
  )

  const configuredSections = Array.isArray(property.image_category_config)
    ? [...property.image_category_config].sort(
        (a: PropertyImageCategoryConfig, b: PropertyImageCategoryConfig) =>
          (a.display_order ?? 999) - (b.display_order ?? 999)
      )
    : []

  const configuredSectionMatchers = configuredSections.map((section: PropertyImageCategoryConfig) => {
    const normalizedSlug = slugifyCategory(section.slug || section.name)
    const normalizedName = slugifyCategory(section.name || section.slug || '')

    return {
      section,
      normalizedSlug,
      normalizedName,
      exactValues: new Set(
        [section.slug, section.name]
          .map((value) => (value || '').trim())
          .filter(Boolean)
      ),
    }
  })

  const imagesByConfiguredSlug = new Map<string, typeof sortedPropertyImages>()
  configuredSectionMatchers.forEach(({ normalizedSlug }) => {
    imagesByConfiguredSlug.set(normalizedSlug, [])
  })

  sortedPropertyImages.forEach((image) => {
    const rawCategory = (image.category || '').trim()
    const normalizedCategory = slugifyCategory(rawCategory)

    const matchedConfig = configuredSectionMatchers.find(({ normalizedSlug, normalizedName, exactValues }) => {
      if (!rawCategory) return false

      return (
        exactValues.has(rawCategory) ||
        normalizedCategory === normalizedSlug ||
        normalizedCategory === normalizedName
      )
    })

    if (matchedConfig) {
      imagesByConfiguredSlug.get(matchedConfig.normalizedSlug)?.push(image)
      return
    }

  })

  const configuredGallerySections = configuredSectionMatchers
    .map(({ section, normalizedSlug }) => ({
      id: section.id || normalizedSlug,
      slug: normalizedSlug,
      name: section.name,
      maxImages: Math.max(1, Number(section.max_images) || 1),
      images: imagesByConfiguredSlug.get(normalizedSlug) || [],
    }))
    .filter((section) => section.images.length > 0)

  const derivedImageSectionsMap = new Map<
    string,
    {
      id: string
      slug: string
      name: string
      maxImages: number
      images: typeof sortedPropertyImages
    }
  >()

  sortedPropertyImages.forEach((image) => {
    const rawCategory = (image.category || '').trim()
    if (!rawCategory) return

    const slug = slugifyCategory(rawCategory)
    const existingSection = derivedImageSectionsMap.get(slug)

    if (existingSection) {
      existingSection.images.push(image)
      existingSection.maxImages = existingSection.images.length
      return
    }

    derivedImageSectionsMap.set(slug, {
      id: slug,
      slug,
      name: titleCaseCategory(slug),
      maxImages: 1,
      images: [image],
    })
  })

  const derivedImageSections = Array.from(derivedImageSectionsMap.values()).filter(
    (section) => section.images.length > 0
  )

  const gallerySections =
    configuredGallerySections.length > 0
      ? configuredGallerySections
      : derivedImageSections.length > 1
        ? derivedImageSections
        : []
  const whereYoullSleep = Array.isArray(property.where_youll_sleep) ? property.where_youll_sleep : []
  const normalizedHostawayListingId =
    property.hostaway_listing_id != null && String(property.hostaway_listing_id).trim() !== ''
      ? Number(property.hostaway_listing_id)
      : null
  const hostawayEnabled = Boolean(
    property.hostaway_connected || (normalizedHostawayListingId && Number.isFinite(normalizedHostawayListingId))
  )

  // JSON-LD structured data for SEO
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'VacationRental',
    name: property.title,
    description: property.description,
    image: property.featured_image_url,
    address: {
      '@type': 'PostalAddress',
      addressLocality: locationName,
      addressRegion: 'BC',
      addressCountry: 'CA',
    },
    numberOfBedrooms: property.bedrooms,
    numberOfBathroomsTotal: property.bathrooms,
    maximumOccupancy: property.max_guests,
    priceRange: priceDisplay,
    url: `${SITE_URL}/properties/${property.slug}`,
  }

  return (
    <>
      {/* Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Breadcrumb */}
      <div className="bg-gradient-to-r from-dark/5 to-transparent border-b border-dark/10">
        <div className="container mx-auto px-4 md:px-8 py-3 md:py-4">
          <div className="flex items-center gap-2 text-sm text-dark/60">
            <Link href="/" className="hover:text-gold transition-colors">Home</Link>
            <span>/</span>
            <Link href="/properties" className="hover:text-gold transition-colors">Properties</Link>
            <span>/</span>
            <span className="text-dark font-medium">{property.title}</span>
          </div>
        </div>
      </div>

      {/* Property Gallery */}
      <section className="container mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-6 md:pb-10">
        {/* Title and Location */}
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 md:mb-5">
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-light" style={{ lineHeight: 1.2 }}>
            {property.title}
          </h1>
          <div className="flex items-center gap-1">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-5 h-5 text-gold"
            >
              <path
                fillRule="evenodd"
                d="M11.54 22.351l.07.04.028.016a.76.76 0 00.723 0l.028-.015.071-.041a16.975 16.975 0 001.144-.742 19.58 19.58 0 002.683-2.282c1.944-1.99 3.963-4.98 3.963-8.827a8.25 8.25 0 00-16.5 0c0 3.846 2.02 6.837 3.963 8.827a19.58 19.58 0 002.682 2.282 16.975 16.975 0 001.145.742zM12 13.5a3 3 0 100-6 3 3 0 000 6z"
                clipRule="evenodd"
              />
            </svg>
            <span className="text-dark/70 text-sm md:text-base">{locationName}</span>
          </div>
        </div>
        <PropertyGallery
          images={galleryImages}
          propertyTitle={property.title}
          propertyId={property.id}
          sections={gallerySections}
        />
      </section>

      {/* Property Details */}
      <section className="container mx-auto px-4 md:px-8 pb-8 md:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 md:gap-16">
          {/* Left Column - Property Information */}
          <div className="min-w-0 lg:col-span-2">
            {/* Quick Stats - Property Highlights */}
            <div className="bg-gradient-to-r from-gold/5 to-transparent border-l-4 border-gold p-4 md:p-5 mb-6 md:mb-8">
              <p className="text-xs font-semibold text-gold uppercase tracking-wider mb-4">Property Highlights</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
                <div className="animate-fadeIn" style={{ animationDelay: '0.1s', animationFillMode: 'both' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Guests</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.max_guests}
                  </div>
                </div>
                <div className="animate-fadeIn" style={{ animationDelay: '0.15s', animationFillMode: 'both' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Bedrooms</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.bedrooms}
                  </div>
                </div>
                <div className="animate-fadeIn" style={{ animationDelay: '0.2s', animationFillMode: 'both' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Bathrooms</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.bathrooms}
                  </div>
                </div>
                <div className="animate-fadeIn" style={{ animationDelay: '0.25s', animationFillMode: 'both' }}>
                  <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Sq. Feet</div>
                  <div className="text-xl md:text-2xl font-semibold text-dark">
                    {property.square_footage ? property.square_footage.toLocaleString('en-US') : 'N/A'}
                  </div>
                </div>
                <div className="animate-fadeIn" style={{ animationDelay: '0.3s', animationFillMode: 'both' }}>
                  {property.price_type === 'inquire' ? (
                    <div>
                      <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">Pricing</div>
                      <div className="text-xl md:text-2xl font-semibold text-gold">
                        Inquire
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="text-dark/50 text-xs uppercase tracking-wide mb-1.5">
                        Per {property.price_type === 'month' ? 'Month' : 'Night'}
                      </div>
                      <div className="text-xl md:text-2xl font-semibold text-gold">
                        ${property.price_per_night ? property.price_per_night.toLocaleString('en-US') : 'N/A'}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <PropertyDetailTabs
              overviewContent={property.overview_content}
              bedroomsContent={property.bedrooms_content}
              pricingContent={property.pricing_content}
              fallbackDescription={property.description}
              whereYoullSleep={whereYoullSleep}
              propertyTitle={property.title}
            />

            {/* Amenities */}
            {amenityGroups.size > 0 && (
              <section aria-labelledby="property-amenities" className="mb-8">
                <h2 id="property-amenities" className="mb-4 text-2xl font-light md:text-3xl">
                  Property Amenities
                </h2>
                <div className="divide-y divide-dark/10 border border-dark/10 bg-white">
                  {Array.from(amenityGroups, ([category, amenities]) => (
                    <details key={category} name="property-amenities" className="group open:bg-gold/5">
                      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-dark hover:bg-gold/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-dark sm:gap-4 sm:px-5 [&::-webkit-details-marker]:hidden">
                        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center border border-gold/30 bg-gold/10 text-gold">
                          <AmenityCategoryIcon category={category} />
                        </span>
                        <span className="min-w-0 flex-1 break-words text-sm font-medium sm:text-base">{category}</span>
                        <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-dark/70">
                          {amenities.length} {amenities.length === 1 ? 'item' : 'items'}
                        </span>
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="size-4 shrink-0 text-dark/70 group-open:rotate-180 motion-safe:transition-transform">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                        </svg>
                      </summary>
                      <ul className="mx-4 grid gap-x-8 gap-y-2.5 border-t border-gold/20 py-4 text-sm leading-relaxed text-dark/80 sm:mx-5 sm:grid-cols-2">
                        {amenities.map((amenity) => (
                          <li key={amenity.id} className="flex items-start gap-2.5">
                            <span aria-hidden="true" className="shrink-0 text-gold">{amenity.icon || '✓'}</span>
                            <span className="min-w-0 break-words">{amenity.name}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              </section>
            )}

          </div>

          {/* Right Column - Booking Form */}
          <div className="lg:col-span-1">
            <div>
              <PropertyBookingForm
                propertySlug={property.slug}
                propertyId={property.id}
                propertyTitle={property.title}
                hostawayConnected={hostawayEnabled}
                hostawayListingId={normalizedHostawayListingId}
                defaultPrice={property.price_per_night}
                maxGuests={property.max_guests}
                priceType={property.price_type}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Location Section */}
      <section className="py-8 md:py-12 bg-light">
        <div className="container mx-auto px-4 md:px-8">
          <h2 className="text-2xl md:text-3xl font-light mb-3 text-dark">Where You'll Stay</h2>
          <p className="text-dark/70 mb-8 md:mb-12">Discover the area surrounding {property.title}</p>

          <div className="bg-white border-2 border-dark/10 shadow-lg overflow-hidden">
            <div className="relative h-64 md:h-96 bg-gradient-to-br from-gold/5 via-white to-gold/10 overflow-hidden">
              {locationDetails.latitude && locationDetails.longitude && googleMapsApiKey ? (
                <div className="relative w-full h-full">
                  <iframe
                    title={`Map for ${property.title}`}
                    width="100%"
                    height="100%"
                    style={{ border: 0 }}
                    loading="lazy"
                    allowFullScreen
                    referrerPolicy="no-referrer-when-downgrade"
                    src={`https://www.google.com/maps/embed/v1/place?key=${googleMapsApiKey}&q=${locationDetails.latitude},${locationDetails.longitude}&zoom=15&maptype=roadmap`}
                  />
                </div>
              ) : (
                <>
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundImage: `
                        linear-gradient(rgba(172, 149, 118, 0.05) 1px, transparent 1px),
                        linear-gradient(90deg, rgba(172, 149, 118, 0.05) 1px, transparent 1px)
                      `,
                      backgroundSize: '40px 40px',
                    }}
                  />

                  <div className="absolute inset-0 bg-gradient-radial from-transparent via-transparent to-white/40" />

                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="relative">
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-32 h-32 border-2 border-gold/30 rounded-full" />
                      </div>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-24 h-24 border-2 border-gold/40 rounded-full" />
                      </div>

                      <div className="relative w-20 h-20 bg-gold flex items-center justify-center shadow-2xl">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          className="w-10 h-10 text-white"
                        >
                          <path
                            fillRule="evenodd"
                            d="M11.54 22.351l.07.04.028.016a.76.76 0 00.723 0l.028-.015.071-.041a16.975 16.975 0 001.144-.742 19.58 19.58 0 002.683-2.282c1.944-1.99 3.963-4.98 3.963-8.827a8.25 8.25 0 00-16.5 0c0 3.846 2.02 6.837 3.963 8.827a19.58 19.58 0 002.682 2.282 16.975 16.975 0 001.145.742zM12 13.5a3 3 0 100-6 3 3 0 000 6z"
                            clipRule="evenodd"
                          />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div className="absolute top-0 left-0 w-32 h-32 border-t-2 border-l-2 border-gold/20" />
                  <div className="absolute top-0 right-0 w-32 h-32 border-t-2 border-r-2 border-gold/20" />
                  <div className="absolute bottom-0 left-0 w-32 h-32 border-b-2 border-l-2 border-gold/20" />
                  <div className="absolute bottom-0 right-0 w-32 h-32 border-b-2 border-r-2 border-gold/20" />
                </>
              )}
            </div>

            <div className="p-6 md:p-8 border-t-2 border-gold/10">
              <div className="flex flex-col gap-4">
                <div>
                  <h3 className="text-xl md:text-2xl font-medium text-dark mb-2">{locationName}</h3>
                  <p className="text-dark/70 leading-relaxed">
                    This luxury property is located in {locationName}, one of British Columbia&apos;s most desirable areas.
                    The location offers easy access to local attractions, dining, and activities.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {property.license_number ? (
        <section className="border-b border-gold/15 bg-white pb-8 md:pb-12">
          <div className="container mx-auto px-4 md:px-8">
            <p className="text-xs uppercase tracking-[0.16em] text-dark/55">
              Provincial License #:{' '}
              <span className="font-medium text-dark/75">{property.license_number}</span>
            </p>
          </div>
        </section>
      ) : null}

      {/* Related Properties */}
      {relatedProperties.length > 0 && (
        <section className="py-10 md:py-14 bg-white">
          <div className="container mx-auto px-4 md:px-8">
            <h2 className="text-2xl md:text-3xl font-light mb-3">Explore Similar Properties</h2>
            <div className="grid md:grid-cols-3 gap-8">
              {relatedProperties
                .filter(p => p.id !== property.id)
                .slice(0, 3)
                .map((relatedProperty) => {
                  const relatedLocationName = getLocationDetails(relatedProperty.location).name
                  const relatedCardImage = getCardImageUrl(relatedProperty)

                  return (
                    <Link
                      key={relatedProperty.id}
                      href={`/properties/${relatedProperty.slug}`}
                      className="group"
                    >
                      <div className="bg-white rounded-lg shadow-sm hover:shadow-lg transition-all duration-300 border border-dark/10 overflow-hidden">
                        <div className="relative h-48 bg-gray-100">
                          {relatedCardImage ? (
                            <Image
                              src={getSupabaseTransformedImageUrl(relatedCardImage, {
                                width: 1080,
                                quality: 56,
                              })}
                              alt={relatedProperty.title}
                              fill
                              sizes="(max-width: 768px) 100vw, (max-width: 1280px) 33vw, 360px"
                              className="object-cover"
                              showLoader
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <span className="text-gray-400">No image available</span>
                            </div>
                          )}
                        </div>
                        <div className="p-6">
                          <h3 className="text-lg font-medium text-dark mb-2 group-hover:text-gold transition-colors line-clamp-2">
                            {relatedProperty.title}
                          </h3>
                          <p className="text-dark/60 text-sm mb-3">{relatedLocationName}</p>
                          <p className="text-sm text-dark/70">
                            {relatedProperty.bedrooms} bedrooms • {relatedProperty.max_guests} guests
                          </p>
                        </div>
                      </div>
                    </Link>
                  )
                })}
            </div>
          </div>
        </section>
      )}

      <section className="py-8 pb-28 md:py-12 md:pb-12 bg-gradient-to-br from-gold/5 to-gold/10">
        <div className="container mx-auto px-4 md:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-2xl md:text-3xl lg:text-4xl font-light mb-4 md:mb-6 text-dark">
              Questions About {property.title}?
            </h2>
            <p className="text-dark text-base md:text-lg mb-8 md:mb-10 leading-relaxed opacity-80">
              Our luxury concierge team is here to help. Whether you need custom arrangements, have special requests, or want to learn more about this property, we&apos;re ready to assist you.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-8 md:px-12 py-3 md:py-4 bg-gold text-white hover:bg-gold/90 transition-all duration-300 shadow-lg hover:shadow-xl font-medium"
              >
                Contact Our Team
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                </svg>
              </Link>
              <a
                href="tel:7788584942"
                className="inline-flex items-center gap-2 px-8 py-3 md:py-4 bg-white border-2 border-gold text-gold hover:bg-gold hover:text-white transition-all duration-300 font-medium"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
                </svg>
                778-858-4942
              </a>
            </div>
            <p className="text-sm text-dark/80 mt-6 font-medium">Available 7 days a week, 9 AM - 9 PM EST</p>
          </div>
        </div>
      </section>

      <style>{`
        .prose h2 {
          font-size: 1.5rem;
          font-weight: 500;
          margin-top: 1.5rem;
          margin-bottom: 1rem;
        }

        .prose h3 {
          font-size: 1.25rem;
          font-weight: 500;
          margin-top: 1rem;
          margin-bottom: 0.75rem;
        }

        .prose p {
          margin-bottom: 1rem;
          color: rgba(34, 41, 51, 0.8);
          line-height: 1.75;
        }

        .prose ul {
          list-style-type: disc;
          margin-left: 1.5rem;
          margin-bottom: 1rem;
        }

        .prose li {
          margin-bottom: 0.5rem;
        }
      `}</style>
    </>
  )
}
