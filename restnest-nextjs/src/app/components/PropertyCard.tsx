'use client'

import Link from 'next/link'
import PropertyImageSlider from '@/components/PropertyImageSlider'
import { getLocationDetails } from '@/lib/supabase-server'

interface PropertyCardProps {
  property: any
  index: number
}

export default function PropertyCard({ property, index }: PropertyCardProps) {
  const propertyImages = (() => {
    if (property.property_images && property.property_images.length > 0) {
      const sortedImages = [...property.property_images].sort((a: any, b: any) => a.order_index - b.order_index)
      return sortedImages.slice(0, 3).map((image: any) => image.image_url)
    } else if (property.featured_image_url) {
      return [property.featured_image_url]
    }
    return ['/propertiescover.jpg']
  })()

  const priceDisplay = property.price_type === 'inquire'
    ? 'Inquire for pricing'
    : `$${property.price_per_night?.toLocaleString('en-US') || 0} / ${property.price_type === 'month' ? 'Month' : 'Night'}`
  const locationName = getLocationDetails(property.location).name || 'Location TBD'

  return (
    <Link
      href={`/properties/${property.slug || ''}`}
      className="block group property-card"
      aria-label={`View details for ${property.title}`}
    >
      <div className="bg-white overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 border border-dark/10 hover:border-gold/30">
        <div className="relative overflow-hidden h-[200px] sm:h-[220px] md:h-[240px] bg-gray-100">
          <PropertyImageSlider
            title={property.title}
            images={propertyImages}
            priority={index < 2}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            swiperId={`home-property-swiper-${index}`}
          />

          {property.is_featured && (
            <div className="absolute top-0 left-0 bg-gold text-white px-4 py-1.5 text-xs font-semibold uppercase tracking-widest z-10">
              Featured
            </div>
          )}
        </div>

        <div className="p-4">
          <h3 className="text-lg font-medium mb-2 text-dark group-hover:text-gold transition-colors line-clamp-2">
            {property.title}
          </h3>

          <div className="flex items-center gap-1 text-dark/60 text-sm mb-3">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4 flex-shrink-0">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
            </svg>
            <span className="truncate">{locationName}</span>
          </div>

          <div className="border-t border-dark/10 pt-3 mt-3">
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="flex flex-col items-center text-center" title={`Sleeps ${property.max_guests || 0} guests`}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-dark/60 mb-1">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                </svg>
                <span className="text-xs text-dark/70 font-medium">{property.max_guests || 0}</span>
                <span className="text-xs text-dark/50 mt-0.5">Guest{property.max_guests !== 1 ? 's' : ''}</span>
              </div>
              <div className="flex flex-col items-center text-center border-x border-dark/10" title={`${property.bedrooms || 0} bedroom${property.bedrooms === 1 ? '' : 's'}`}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-dark/60 mb-1">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5h18M3 18h18M3 18V6.75a.75.75 0 01.75-.75H6a.75.75 0 01.75.75V10.5M21 18V10.5a3 3 0 00-3-3h-3.75a.75.75 0 00-.75.75V10.5" />
                </svg>
                <span className="text-xs text-dark/70 font-medium">{property.bedrooms || 0}</span>
                <span className="text-xs text-dark/50 mt-0.5">Bed{property.bedrooms !== 1 ? 's' : ''}</span>
              </div>
              <div className="flex flex-col items-center text-center" title={`${property.bathrooms || 0} bathroom${property.bathrooms === 1 ? '' : 's'}`}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 text-dark/60 mb-1">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 4h8m-4 0v2.25M6 9h12M6 9v10.5M18 9v10.5M9 13.5v.01M12 13.5v.01M15 13.5v.01M9 16.5v.01M12 16.5v.01M15 16.5v.01" />
                </svg>
                <span className="text-xs text-dark/70 font-medium">{property.bathrooms || 0}</span>
                <span className="text-xs text-dark/50 mt-0.5">Bath{property.bathrooms !== 1 ? 's' : ''}</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-dark/10">
              <span className="text-xs uppercase tracking-wide text-dark/50">From</span>
              <span className="text-base font-semibold text-gold">{priceDisplay}</span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  )
}
