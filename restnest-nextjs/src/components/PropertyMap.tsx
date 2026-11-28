'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { GoogleMap, InfoWindowF, MarkerF } from '@react-google-maps/api'
import { propertyMapStyles } from './property-map-styles'
import { getLocationDetails } from '@/lib/supabase-server'
import Image from '@/components/OptimizedImage'
import { getSupabaseTransformedImageUrl } from '@/lib/image-url'

interface PropertyMapProps {
  properties: Array<{
    id: string
    title: string
    location: string | { name?: string; latitude?: number; longitude?: number }
    slug: string
    bedrooms?: number | null
    bathrooms?: number | null
    max_guests?: number | null
    price_per_night?: number | null
    price_type?: string | null
    featured_image_url?: string | null
    property_images?: Array<{ image_url: string; order_index: number }>
  }>
  onPropertyClick?: (propertyId: string) => void
  height?: string
  zoom?: number
}

const defaultCenter = { lat: 49.2827, lng: -123.1207 }
const mapContainerStyle = { width: '100%', height: '100%' }
const mapOptions: google.maps.MapOptions = {
  disableDefaultUI: true,
  zoomControl: true,
  streetViewControl: false,
  mapTypeControl: false,
  fullscreenControl: false,
  gestureHandling: 'cooperative',
  styles: [
    { elementType: 'geometry', stylers: [{ color: '#212121' }] },
    { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#757575' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#212121' }] },
    { featureType: 'administrative.province', elementType: 'labels.text.fill', stylers: [{ color: '#C9A961' }] },
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },
    { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: '#2c2c2c' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3c3c3c' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#000000' }] },
  ],
}

const mapIcon = (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
  </svg>
)

const expandIcon = (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15" />
  </svg>
)

const collapseIcon = (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" />
  </svg>
)

function getImageUrl(property: PropertyMapProps['properties'][number]) {
  if (property.property_images?.length) {
    const sorted = [...property.property_images].sort((a, b) => a.order_index - b.order_index)
    return getSupabaseTransformedImageUrl(sorted[0]?.image_url || '', {
      width: 520,
      quality: 40,
    })
  }

  return getSupabaseTransformedImageUrl(property.featured_image_url || '', {
    width: 520,
    quality: 40,
  })
}

function getMarkerIcon(isActive: boolean): google.maps.Symbol {
  return {
    path: google.maps.SymbolPath.CIRCLE,
    fillColor: isActive ? '#ffffff' : '#C9A961',
    fillOpacity: 1,
    strokeColor: isActive ? '#C9A961' : '#1a1a1a',
    strokeWeight: isActive ? 3 : 2,
    scale: isActive ? 12 : 10,
  }
}

export default function PropertyMap({
  properties,
  onPropertyClick,
  height = '450px',
  zoom = 7,
}: PropertyMapProps) {
  const mapRef = useRef<google.maps.Map | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)
  const [activePropertyId, setActivePropertyId] = useState<string | null>(null)

  const propertiesWithCoords = useMemo(() => {
    return properties
      .map((property) => {
        const location = getLocationDetails(property.location as any)
        const lat = typeof location.latitude === 'string' ? Number(location.latitude) : location.latitude
        const lng = typeof location.longitude === 'string' ? Number(location.longitude) : location.longitude

        if (!lat || !lng || Number.isNaN(lat) || Number.isNaN(lng)) {
          return null
        }

        return {
          ...property,
          coordinates: { lat, lng },
          locationName: location.name,
        }
      })
      .filter((property): property is NonNullable<typeof property> => property !== null)
  }, [properties])

  useEffect(() => {
    if (!mapRef.current || !propertiesWithCoords.length) return

    if (propertiesWithCoords.length === 1) {
      mapRef.current.panTo(propertiesWithCoords[0].coordinates)
      mapRef.current.setZoom(11)
      return
    }

    const bounds = new google.maps.LatLngBounds()
    propertiesWithCoords.forEach((property) => bounds.extend(property.coordinates))
    mapRef.current.fitBounds(bounds, 60)
  }, [propertiesWithCoords, isExpanded])

  useEffect(() => {
    if (!mapRef.current) return
    const timeoutId = window.setTimeout(() => {
      google.maps.event.trigger(mapRef.current as google.maps.Map, 'resize')
    }, 350)

    return () => window.clearTimeout(timeoutId)
  }, [isExpanded])

  if (!propertiesWithCoords.length) {
    return null
  }

  const activeProperty =
    propertiesWithCoords.find((property) => property.id === activePropertyId) || propertiesWithCoords[0]

  return (
    <>
      <div className={`properties-map-container ${isExpanded ? 'expanded' : ''}`} style={{ height: isExpanded ? undefined : height }}>
        <div className="map-header">
          <div className="map-header-content">
            <div className="map-title">
              {mapIcon}
              <span>Explore Our Locations</span>
            </div>
            <div className="map-count">
              {propertiesWithCoords.length} {propertiesWithCoords.length === 1 ? 'Property' : 'Properties'}
            </div>
          </div>
          <button
            className="expand-btn"
            onClick={() => setIsExpanded((value) => !value)}
            aria-label={isExpanded ? 'Collapse map' : 'Expand map'}
            type="button"
          >
            {isExpanded ? collapseIcon : expandIcon}
          </button>
        </div>

        <div className="map-element">
          <GoogleMap
            mapContainerStyle={mapContainerStyle}
            center={propertiesWithCoords[0]?.coordinates || defaultCenter}
            zoom={zoom}
            options={mapOptions}
            onLoad={(map) => {
              mapRef.current = map
            }}
            onUnmount={() => {
              mapRef.current = null
            }}
            onClick={() => {
              setActivePropertyId(null)
            }}
          >
            {propertiesWithCoords.map((property) => (
              <MarkerF
                key={property.id}
                position={property.coordinates}
                icon={getMarkerIcon(property.id === activePropertyId)}
                onClick={() => {
                  setActivePropertyId(property.id)
                  onPropertyClick?.(property.id)
                }}
              />
            ))}

            {activePropertyId && activeProperty && (
              <InfoWindowF
                position={activeProperty.coordinates}
                onCloseClick={() => setActivePropertyId(null)}
                options={{ pixelOffset: new google.maps.Size(0, -8) }}
              >
                <div className="map-popup">
                  {getImageUrl(activeProperty) ? (
                    <div className="relative w-full h-[140px] overflow-hidden">
                      <Image
                        src={getImageUrl(activeProperty)}
                        alt={activeProperty.title}
                        fill
                        sizes="260px"
                        className="popup-image object-cover"
                      />
                    </div>
                  ) : null}
                  <div className="popup-content">
                    <h3 className="popup-title">{activeProperty.title}</h3>
                    <p className="popup-location">{activeProperty.locationName}</p>
                    <div className="popup-details">
                      <span>{activeProperty.bedrooms || 0} bed</span>
                      <span>{activeProperty.bathrooms || 0} bath</span>
                      <span>{activeProperty.max_guests || 0} guests</span>
                    </div>
                    <div className="popup-price">
                      ${activeProperty.price_per_night?.toLocaleString('en-US') || '0'}
                      <span>/{activeProperty.price_type === 'month' ? 'mo' : 'night'}</span>
                    </div>
                    <Link href={`/properties/${activeProperty.slug}`} className="popup-link">
                      View Property
                    </Link>
                  </div>
                </div>
              </InfoWindowF>
            )}
          </GoogleMap>
        </div>

        <div className="map-legend">
          <div className="legend-item">
            <div className="legend-marker" />
            <span>Click marker for details</span>
          </div>
        </div>
      </div>

      <style>{propertyMapStyles}</style>
    </>
  )
}
