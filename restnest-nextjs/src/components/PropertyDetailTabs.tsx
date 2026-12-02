'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from '@/components/OptimizedImage'
import { getSupabaseTransformedImageUrl } from '@/lib/image-url'
import { PROPERTY_POLICIES_HTML } from '@/lib/property-policies'

interface SleepRoom {
  id?: string
  image_url: string
  title: string
  description: string
}

interface PropertyDetailTabsProps {
  overviewContent?: string | null
  bedroomsContent?: string | null
  pricingContent?: string | null
  fallbackDescription: string
  whereYoullSleep?: SleepRoom[] | null
  propertyTitle?: string
}

type TabKey = 'overview' | 'bedrooms' | 'pricing' | 'policies'

export default function PropertyDetailTabs({
  overviewContent,
  bedroomsContent,
  pricingContent,
  fallbackDescription,
  whereYoullSleep,
  propertyTitle,
}: PropertyDetailTabsProps) {
  const hasSleepRooms = Array.isArray(whereYoullSleep) && whereYoullSleep.length > 0
  const getSleepRoomImageSrc = (src: string, mobileVariant: boolean) =>
    getSupabaseTransformedImageUrl(src, {
      width: mobileVariant ? 960 : 1280,
      quality: mobileVariant ? 56 : 64,
    })

  const tabs = useMemo(
    () => [
      { key: 'overview' as const, label: 'Overview', content: overviewContent },
      {
        key: 'bedrooms' as const,
        label: 'Bedrooms & Spaces',
        content: bedroomsContent,
        hasSupplementalContent: hasSleepRooms,
      },
      { key: 'pricing' as const, label: 'Rates', content: pricingContent },
      // Shared for all properties (see src/lib/property-policies.ts)
      { key: 'policies' as const, label: 'Policies', content: PROPERTY_POLICIES_HTML },
    ],
    [overviewContent, bedroomsContent, pricingContent, hasSleepRooms]
  )

  const availableTabs = tabs.filter((tab) => tab.content || ('hasSupplementalContent' in tab && tab.hasSupplementalContent))
  // The policies tab always has content, so gate the tabbed layout on property-specific content
  const hasPropertyContent = Boolean(overviewContent || bedroomsContent || pricingContent || hasSleepRooms)
  const [activeTab, setActiveTab] = useState<TabKey>(availableTabs[0]?.key || 'overview')
  const desktopSleepRef = useRef<HTMLDivElement | null>(null)
  const [canScrollSleepPrev, setCanScrollSleepPrev] = useState(false)
  const [canScrollSleepNext, setCanScrollSleepNext] = useState(false)

  const activeContent = tabs.find((tab) => tab.key === activeTab)?.content || availableTabs[0]?.content
  const totalSleepRooms = whereYoullSleep?.length || 0

  useEffect(() => {
    if (activeTab !== 'bedrooms' || !hasSleepRooms) return

    const container = desktopSleepRef.current
    if (!container) return

    const updateScrollState = () => {
      const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth)
      setCanScrollSleepPrev(container.scrollLeft > 4)
      setCanScrollSleepNext(container.scrollLeft < maxScrollLeft - 4)
    }

    updateScrollState()
    container.addEventListener('scroll', updateScrollState, { passive: true })
    window.addEventListener('resize', updateScrollState)

    return () => {
      container.removeEventListener('scroll', updateScrollState)
      window.removeEventListener('resize', updateScrollState)
    }
  }, [activeTab, hasSleepRooms, totalSleepRooms])

  const scrollSleepRooms = (direction: 'prev' | 'next') => {
    const container = desktopSleepRef.current
    if (!container) return

    container.scrollBy({
      left: direction === 'prev' ? -container.clientWidth * 0.72 : container.clientWidth * 0.72,
      behavior: 'smooth',
    })
  }

  const handleSleepRoomClick = useCallback((imageUrl: string, roomTitle: string) => {
    window.dispatchEvent(
      new CustomEvent('openGalleryWithImage', { detail: { imageUrl, roomTitle } })
    )
  }, [])

  if (!hasPropertyContent) {
    return (
      <div className="mb-8">
        <h2 className="text-2xl md:text-3xl font-light text-dark mb-4">About This Property</h2>
        <div className="prose prose-lg max-w-none">
          <p className="text-dark/70 leading-relaxed whitespace-pre-line">{fallbackDescription}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="mb-6 md:mb-8">
      <div className="mb-3 flex gap-1.5 overflow-x-auto py-1 md:mb-6 md:flex-wrap md:gap-2">
        {availableTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            aria-pressed={activeTab === tab.key}
            aria-label={tab.label}
            className={`flex min-h-11 shrink-0 items-center whitespace-nowrap border px-2.5 text-sm font-medium transition-colors sm:px-4 md:px-6 md:text-base ${
              activeTab === tab.key
                ? 'border-gold bg-gold text-white'
                : 'bg-white border-dark/10 text-dark/70 hover:border-gold/50 hover:text-gold'
            }`}
          >
            {tab.key === "bedrooms" ? <><span className="md:hidden">Bedrooms</span><span className="hidden md:inline">{tab.label}</span></> : tab.label}
          </button>
        ))}
      </div>
      <div className="prose prose-lg max-w-none" dangerouslySetInnerHTML={{ __html: activeContent || '' }} />

      {activeTab === 'bedrooms' && hasSleepRooms && (
        <section className="mt-8 flex flex-col gap-6 border-t border-dark/10 pt-8 lg:gap-8 lg:py-10">
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-medium text-dark md:text-[1.85rem]">Where You&apos;ll Sleep</h3>

              {totalSleepRooms > 1 && (
                <div className="hidden items-center gap-1 md:flex">
                  <button
                    type="button"
                    onClick={() => scrollSleepRooms('prev')}
                    disabled={!canScrollSleepPrev}
                    className="inline-flex size-8 items-center justify-center rounded-full border border-dark/12 bg-white text-dark shadow-sm transition-colors hover:border-gold/50 hover:text-gold disabled:pointer-events-none disabled:opacity-30"
                    aria-label="previous"
                  >
                    <svg className="size-4" aria-hidden="true" viewBox="0 0 24 24" fill="none">
                      <path d="M15 20L8.414 13.414c-.781-.781-.781-2.047 0-2.828L15 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollSleepRooms('next')}
                    disabled={!canScrollSleepNext}
                    className="inline-flex size-8 items-center justify-center rounded-full border border-dark/12 bg-white text-dark shadow-sm transition-colors hover:border-gold/50 hover:text-gold disabled:pointer-events-none disabled:opacity-30"
                    aria-label="next"
                  >
                    <svg className="size-4" aria-hidden="true" viewBox="0 0 24 24" fill="none">
                      <path d="M9 4l6.586 6.586c.781.781.781 2.047 0 2.828L9 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div
            ref={desktopSleepRef}
            className="hidden gap-4 overflow-x-auto scrollbar-hide snap-x snap-mandatory scroll-smooth overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden md:flex"
          >
            {whereYoullSleep.map((room, index) => (
              <div
                key={room.id || `${room.title}-${index}-desktop`}
                className="flex min-w-[40%] snap-start flex-col items-start lg:min-w-[calc(50%-8px)]"
              >
                <button type="button" className="mb-3 w-full overflow-hidden rounded-xl group cursor-pointer" onClick={() => room.image_url && handleSleepRoomClick(room.image_url, room.title || `Room ${index + 1}`)}>
                  <div className="relative aspect-[136/93] w-full">
                    {room.image_url ? (
                      <Image
                        src={getSleepRoomImageSrc(room.image_url, false)}
                        alt={room.title || `${propertyTitle || 'Property'} sleeping arrangement ${index + 1}`}
                        fill
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        sizes="(max-width: 1279px) 40vw, 50vw"
                        showLoader
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center bg-dark/5 text-sm text-dark/40">
                        No room image
                      </div>
                    )}
                  </div>
                </button>

                <div className="flex flex-col items-start gap-1.5 self-stretch">
                  <p className="text-base font-medium text-dark md:text-lg">
                    {room.title || `Room ${index + 1}`}
                  </p>
                  {room.description && (
                    <p className="text-sm font-normal text-dark/62 md:text-base">
                      {room.description}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="relative w-full overflow-x-auto scrollbar-hide snap-x snap-mandatory scroll-smooth overscroll-x-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden md:hidden">
            <div className="flex w-fit items-start self-stretch gap-4 px-5">
              {whereYoullSleep.map((room, index) => (
                <div
                  key={room.id || `${room.title}-${index}-mobile`}
                  className="flex min-w-[60vw] max-w-[60vw] snap-start flex-col items-start"
                >
                  <button type="button" className="mb-3 w-full overflow-hidden rounded-xl" onClick={() => room.image_url && handleSleepRoomClick(room.image_url, room.title || `Room ${index + 1}`)}>
                    <div className="relative aspect-[136/93] w-full">
                      {room.image_url ? (
                        <Image
                          src={getSleepRoomImageSrc(room.image_url, true)}
                          alt={room.title || `${propertyTitle || 'Property'} sleeping arrangement ${index + 1}`}
                          fill
                          className="h-full w-full object-cover"
                          sizes="60vw"
                          showLoader
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-dark/5 text-sm text-dark/40">
                          No room image
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-col items-start gap-1.5 self-stretch">
                    <p className="text-base font-medium text-dark">
                      {room.title || `Room ${index + 1}`}
                    </p>
                    {room.description && (
                      <p className="text-sm font-normal text-dark/62">
                        {room.description}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
