'use client'

import dynamic from 'next/dynamic'
import { MapProvider } from '@/providers/map-provider'

interface PropertyMapWrapperProps {
  properties: Array<{
    id: string
    title: string
    location: string | { name?: string; latitude?: number; longitude?: number }
    slug: string
  }>
  height?: string
  zoom?: number
}

const DynamicPropertyMap = dynamic(() => import('./PropertyMap'), {
  ssr: false,
})

export default function PropertyMapWrapper(props: PropertyMapWrapperProps) {
  if (!props.properties.length) {
    return null
  }

  return (
    <MapProvider>
      <DynamicPropertyMap {...props} />
    </MapProvider>
  )
}
