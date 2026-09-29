'use client'

import { Libraries, useJsApiLoader } from '@react-google-maps/api'
import type { ReactNode } from 'react'

const libraries: Libraries = ['places', 'drawing', 'geometry']
const googleMapsApiKey =
  process.env.NEXT_PUBLIC_GOOGLE_MAP_API || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ''

export function MapProvider({ children }: { children: ReactNode }) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'restnest-google-maps',
    googleMapsApiKey,
    libraries,
  })

  if (loadError) {
    return (
      <div className="flex h-full min-h-[320px] items-center justify-center bg-[#1a1a1a] px-4 text-center text-sm text-white/70">
        Encountered error while loading Google Maps
      </div>
    )
  }

  if (!isLoaded) {
    return (
      <div className="flex h-full min-h-[320px] items-center justify-center bg-[#1a1a1a] px-4 text-center text-sm text-white/70">
        Map script is loading...
      </div>
    )
  }

  return <>{children}</>
}
