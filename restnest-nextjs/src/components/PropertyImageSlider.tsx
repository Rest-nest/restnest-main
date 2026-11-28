'use client'

import Image from '@/components/OptimizedImage'
import { useEffect, useState } from 'react'
import { getSupabaseTransformedImageUrl } from '@/lib/image-url'

interface PropertyImageSliderProps {
  title: string
  images: string[]
  priority?: boolean
  sizes: string
  swiperId: string
}

const MOBILE_SLIDER_IMAGE_WIDTH = 500
const DESKTOP_SLIDER_IMAGE_WIDTH = 600
const MOBILE_SLIDER_IMAGE_QUALITY = 56
const DESKTOP_SLIDER_IMAGE_QUALITY = 64

export default function PropertyImageSlider({
  title,
  images,
  priority = false,
  sizes,
}: PropertyImageSliderProps) {
  const slides = images.length > 0 ? images : ['/propertiescover.jpg']
  const [activeIndex, setActiveIndex] = useState(0)
  const [isMobile, setIsMobile] = useState(false)
  const [requestedSlides, setRequestedSlides] = useState<Set<number>>(() => new Set([0]))
  const [loadedSlides, setLoadedSlides] = useState<Set<number>>(() => new Set())
  const getSlideSrc = (src: string, mobileVariant: boolean) =>
    getSupabaseTransformedImageUrl(src, {
      width: mobileVariant ? MOBILE_SLIDER_IMAGE_WIDTH : DESKTOP_SLIDER_IMAGE_WIDTH,
      quality: mobileVariant ? MOBILE_SLIDER_IMAGE_QUALITY : DESKTOP_SLIDER_IMAGE_QUALITY,
    })

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)')
    const updateIsMobile = () => setIsMobile(mediaQuery.matches)

    updateIsMobile()
    mediaQuery.addEventListener('change', updateIsMobile)

    return () => mediaQuery.removeEventListener('change', updateIsMobile)
  }, [])

  useEffect(() => {
    if (isMobile) {
      setRequestedSlides(new Set([0]))
      setActiveIndex(0)
      return
    }

    setRequestedSlides((current) => {
      if (slides.length <= 1 || current.has(1)) return current
      const next = new Set(current)
      next.add(1)
      return next
    })
  }, [isMobile, slides.length])

  const requestSlide = (index: number) => {
    setRequestedSlides((current) => {
      if (current.has(index)) return current
      const next = new Set(current)
      next.add(index)
      return next
    })
  }

  const markSlideLoaded = (index: number) => {
    setLoadedSlides((current) => {
      if (current.has(index)) return current
      const next = new Set(current)
      next.add(index)
      return next
    })
  }

  const goToSlide = (index: number) => {
    if (isMobile) return
    requestSlide(index)
    setActiveIndex(index)
  }

  const goToPrevious = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    goToSlide(activeIndex === 0 ? slides.length - 1 : activeIndex - 1)
  }

  const goToNext = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    goToSlide(activeIndex === slides.length - 1 ? 0 : activeIndex + 1)
  }

  if (isMobile) {
    return (
      <div className="relative h-full w-full overflow-hidden bg-gray-100">
        <Image
          src={getSlideSrc(slides[0], true)}
          alt={`${title} - Image 1`}
          fill
          className="w-full h-full object-cover"
          priority={priority}
          sizes={sizes}
          quality={MOBILE_SLIDER_IMAGE_QUALITY}
        />
      </div>
    )
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-gray-100">
      {slides.map((imgSrc, imgIndex) => {
        const isActive = imgIndex === activeIndex
        const isRequested = requestedSlides.has(imgIndex)

        return (
          <div
            key={`${title}-${imgIndex}`}
            className={`absolute inset-0 transition-opacity duration-300 ${
              isActive ? 'opacity-100 z-[2]' : 'opacity-0 pointer-events-none z-0'
            }`}
            aria-hidden={!isActive}
          >
            {isRequested ? (
              <>
                {!loadedSlides.has(imgIndex) && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-dark/10 backdrop-blur-[1px]">
                    <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/50 border-t-gold" />
                  </div>
                )}
                <Image
                  src={getSlideSrc(imgSrc, false)}
                  alt={`${title} - Image ${imgIndex + 1}`}
                  fill
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  priority={priority && imgIndex === 0}
                  sizes={sizes}
                  quality={DESKTOP_SLIDER_IMAGE_QUALITY}
                  onLoad={() => markSlideLoaded(imgIndex)}
                />
              </>
            ) : (
              <div className="absolute inset-0 bg-gray-100" />
            )}
          </div>
        )
      })}

      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={goToPrevious}
            className="absolute left-3 top-1/2 z-[3] flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-dark opacity-0 shadow-md transition-all duration-300 hover:scale-110 hover:bg-gold hover:text-white group-hover:opacity-100"
            aria-label="Previous image"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="h-4 w-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={goToNext}
            className="absolute right-3 top-1/2 z-[3] flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-dark opacity-0 shadow-md transition-all duration-300 hover:scale-110 hover:bg-gold hover:text-white group-hover:opacity-100"
            aria-label="Next image"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="h-4 w-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
            </svg>
          </button>

          <div className="absolute bottom-3 left-1/2 z-[3] flex -translate-x-1/2 items-center gap-2">
            {slides.map((_, imgIndex) => (
              <button
                key={`dot-${imgIndex}`}
                type="button"
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  goToSlide(imgIndex)
                }}
                className={`h-2 w-2 rounded-full shadow-sm transition-all duration-300 ${
                  imgIndex === activeIndex
                    ? 'scale-125 bg-gold'
                    : 'bg-white/70 hover:bg-white'
                }`}
                aria-label={`Go to image ${imgIndex + 1}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
