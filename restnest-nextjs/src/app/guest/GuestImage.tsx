'use client'

import Image, { type ImageProps } from 'next/image'
import { MEDIA_HOSTS } from '@/lib/media-hosts'

// Media origins come from src/lib/media-hosts.js so this set, next.config.js and the
// layout preconnects move together (see that file for what each omission costs).
const optimizedHosts = new Set([
  'images.unsplash.com', 'restnest.ca', 'placehold.co', ...MEDIA_HOSTS,
])

function canOptimize(src: ImageProps['src']) {
  if (typeof src !== 'string') return true
  if (src.startsWith('/') && !src.startsWith('//')) return true
  try {
    const url = new URL(src)
    return url.protocol === 'https:' && !url.port && !url.username && !url.password
      && (optimizedHosts.has(url.hostname)
        || (url.hostname === 'www.visitwestside.com' && url.pathname.startsWith('/wp-content/uploads/')))
  } catch { return false }
}

/** Responsive derivatives for known image sources; preserve support for other admin photo URLs. */
export default function GuestImage({ src, alt, ...props }: ImageProps) {
  return <Image src={src} alt={alt} {...props} unoptimized={!canOptimize(src)} decoding="async" />
}
