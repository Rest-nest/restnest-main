'use client'

import { createPortal } from 'react-dom'
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from '@/components/OptimizedImage'
import { trackGalleryViewed } from '@/lib/analytics'
import { solidColorDataURL } from '@/lib/image-placeholder'
import { getSupabaseTransformedImageUrl } from '@/lib/image-url'

interface PropertyImage {
  id: string
  image_url: string
  alt_text?: string
  category?: string | null
}

interface PropertyImageSection {
  id: string
  slug: string
  name: string
  maxImages: number
  images: PropertyImage[]
}

interface PropertyGalleryProps {
  images: PropertyImage[]
  propertyTitle: string
  propertyId: string
  sections?: PropertyImageSection[]
}

const normalizeCategorySlug = (value?: string | null) =>
  (value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/* ── Performance-tuned batch sizes ── */
const MOBILE_SECTION_BATCH_SIZE = 2        // one visual row per chunk on mobile
const DESKTOP_CHUNK_SIZE = 6               // smaller chunks = less DOM pressure
const DESKTOP_CHUNK_PRELOAD_PX = 180       // conservative preload margin
const MOBILE_CHUNK_PRELOAD_PX = 96
const MOBILE_ACTIVE_CHUNK_RADIUS = 0
const DESKTOP_ACTIVE_CHUNK_RADIUS = 0
const MOBILE_PINNED_TOP_CHUNKS = 1
const GALLERY_BLUR_DATA_URL = solidColorDataURL('#f3f4f6')
const MOBILE_IMAGE_FADE_IN_MS = 0
const DESKTOP_IMAGE_FADE_IN_MS = 180
const LIGHTBOX_FORWARD_PREFETCH_COUNT = 2
const MOBILE_GALLERY_THUMB_QUALITY = 40
const DESKTOP_GALLERY_THUMB_QUALITY = 48
const MOBILE_HERO_QUALITY = 60
const MOBILE_HERO_SECONDARY_QUALITY = 50
const DESKTOP_HERO_QUALITY = 68
const DESKTOP_HERO_SECONDARY_QUALITY = 56
const LIGHTBOX_MOBILE_QUALITY = 70
const LIGHTBOX_DESKTOP_QUALITY = 78
const LIGHTBOX_MOBILE_MAX_WIDTH = 960
const LIGHTBOX_DESKTOP_MAX_WIDTH = 1600
const LIGHTBOX_DESKTOP_SIZES = '(max-width: 768px) 100vw, (max-width: 1800px) 92vw, 1600px'
const MOBILE_HERO_PRIMARY_WIDTH = 960
const MOBILE_HERO_SECONDARY_WIDTH = 700
const DESKTOP_HERO_PRIMARY_WIDTH = 1600
const DESKTOP_HERO_SECONDARY_WIDTH = 960
const MOBILE_WIDE_TILE_WIDTH = 900
const MOBILE_COMPACT_TILE_WIDTH = 480
const DESKTOP_WIDE_TILE_WIDTH = 1280
const DESKTOP_COMPACT_TILE_WIDTH = 720

const isWideSectionTile = (index: number, count: number) => {
  if (count === 1) return true
  if (count % 2 === 1 && index === count - 1) return true
  return false
}

const getSectionTileClasses = (index: number, count: number, isMobile = false) => {
  if (isMobile) {
    if (count === 1 || (count % 2 === 1 && index === count - 1)) return 'col-span-2 aspect-[4/3]'
    return 'aspect-[4/3]'
  }
  if (isWideSectionTile(index, count)) return 'col-span-2 aspect-[16/9]'
  return 'aspect-[329/240]'
}

const getSectionTileSizes = (index: number, count: number, isMobile = false) => {
  if (isMobile) {
    if (count === 1 || (count % 2 === 1 && index === count - 1)) return 'calc(100vw - 2rem)'
    return 'calc((100vw - 2.5rem) / 2)'
  }
  if (isWideSectionTile(index, count)) return '(max-width: 1024px) 100vw, 860px'
  return '(max-width: 1024px) 50vw, 360px'
}

const getSectionTileWidth = (index: number, count: number, isMobile = false) => {
  if (isMobile) {
    const isWide = count === 1 || (count % 2 === 1 && index === count - 1)
    return isWide ? MOBILE_WIDE_TILE_WIDTH : MOBILE_COMPACT_TILE_WIDTH
  }

  return isWideSectionTile(index, count) ? DESKTOP_WIDE_TILE_WIDTH : DESKTOP_COMPACT_TILE_WIDTH
}

const getChunkIntrinsicSize = (start: number, end: number, totalCount: number) => {
  let rowUnits = 0

  for (let index = start; index < end; index += 1) {
    rowUnits += isWideSectionTile(index, totalCount) ? 1 : 0.5
  }

  const rows = Math.max(1, Math.ceil(rowUnits))
  const estimatedHeight = rows * 265 + Math.max(0, rows - 1) * 12

  return `${estimatedHeight}px`
}

interface GalleryChunk {
  key: string
  start: number
  end: number
  intrinsicSize: string
  chunkIndex: number
}

const loadedLightboxImageSources = new Set<string>()

const buildSectionChunks = (slug: string, imageCount: number, chunkSize: number): GalleryChunk[] => {
  const chunks: GalleryChunk[] = []

  for (let start = 0, chunkIndex = 0; start < imageCount; start += chunkSize, chunkIndex += 1) {
    const end = Math.min(imageCount, start + chunkSize)

    chunks.push({
      key: `${slug}-${chunkIndex}`,
      start,
      end,
      intrinsicSize: getChunkIntrinsicSize(start, end, imageCount),
      chunkIndex,
    })
  }

  return chunks
}

const mergeActivatedChunkState = (
  current: Record<string, boolean>,
  next: Record<string, boolean>
) => {
  const hasNewKeys = Object.keys(next).some((key) => !current[key])

  if (!hasNewKeys) return current

  return {
    ...current,
    ...next,
  }
}


/* ── Lightweight gallery tile — no wrapper div overhead ── */
function GalleryImage({
  src,
  alt,
  className,
  sizes = '(max-width: 768px) 45vw, 360px',
  sourceWidth,
  loading = 'lazy',
  fetchPriority = 'low',
  quality = DESKTOP_GALLERY_THUMB_QUALITY,
  placeholder = 'blur',
  fadeInDurationMs = DESKTOP_IMAGE_FADE_IN_MS,
}: {
  src: string
  alt: string
  className: string
  sizes?: string
  sourceWidth?: number
  loading?: 'lazy' | 'eager'
  fetchPriority?: 'high' | 'low' | 'auto'
  quality?: number
  placeholder?: 'blur' | 'empty'
  fadeInDurationMs?: number
}) {
  const transformedSrc = getSupabaseTransformedImageUrl(src, {
    width: sourceWidth,
    quality,
  })

  return (
    <Image
      src={transformedSrc}
      alt={alt}
      fill
      className={className}
      sizes={sizes}
      loading={loading}
      fetchPriority={fetchPriority}
      quality={quality}
      placeholder={placeholder}
      blurDataURL={placeholder === 'blur' ? GALLERY_BLUR_DATA_URL : undefined}
      fadeInDurationMs={fadeInDurationMs}
      decoding="async"
    />
  )
}

function GalleryChunkPlaceholder({ intrinsicSize }: { intrinsicSize: string }) {
  return (
    <div
      aria-hidden="true"
      className="w-full rounded-[1rem] bg-gray-50/70 ring-1 ring-dark/6"
      style={{ height: intrinsicSize }}
    />
  )
}

/* ── Single image viewer — self-contained loading state, keyed by src ── */
function SingleImageViewer({
  src,
  alt,
  quality,
  sourceWidth,
  isActive,
  loading,
  fetchPriority,
  onStatusChange,
}: {
  src: string
  alt: string
  quality: number
  sourceWidth: number
  isActive: boolean
  loading: 'lazy' | 'eager'
  fetchPriority: 'high' | 'low' | 'auto'
  onStatusChange?: (isReady: boolean) => void
}) {
  const transformedSrc = getSupabaseTransformedImageUrl(src, {
    width: sourceWidth,
    quality,
  })
  const [loaded, setLoaded] = useState(() => loadedLightboxImageSources.has(transformedSrc))
  const effectiveFetchPriority = isActive && !loaded ? fetchPriority : 'low'

  useEffect(() => {
    const isReady = loadedLightboxImageSources.has(transformedSrc)
    setLoaded(isReady)
    onStatusChange?.(isReady)
  }, [onStatusChange, transformedSrc])

  return (
    <>
      {isActive && !loaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="w-12 h-12 border-4 border-gold/30 border-t-gold animate-spin" />
          <span className="text-white text-sm">Loading image...</span>
        </div>
      )}
      <img
        src={transformedSrc}
        alt={alt}
        className={`absolute inset-0 h-full w-full object-contain ${
          isActive && loaded ? 'z-[1] opacity-100' : 'pointer-events-none opacity-0'
        }`}
        loading={loading}
        fetchPriority={effectiveFetchPriority}
        decoding={isActive ? 'sync' : 'async'}
        onLoad={() => {
          loadedLightboxImageSources.add(transformedSrc)
          setLoaded(true)
          onStatusChange?.(true)
        }}
        onError={() => {
          setLoaded(true)
          onStatusChange?.(true)
        }}
      />
    </>
  )
}

export default function PropertyGallery({ images, propertyTitle, propertyId, sections = [] }: PropertyGalleryProps) {
  const [galleryModalOpen, setGalleryModalOpen] = useState(false)
  const lightboxCloseRef = useRef<HTMLButtonElement>(null)
  const lightboxTriggerRef = useRef<HTMLElement | null>(null)
  const [singleImageViewOpen, setSingleImageViewOpen] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [returnToGalleryOnClose, setReturnToGalleryOnClose] = useState(false)
  const [isMounted, setIsMounted] = useState(false)
  const [mobileHeroIndex, setMobileHeroIndex] = useState(0)
  // Initialize from matchMedia synchronously to avoid layout shift on mount
  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(max-width: 767px)').matches
  })
  const [activeSectionSlug, setActiveSectionSlug] = useState('')
  const [requestedPreviewImages, setRequestedPreviewImages] = useState<Set<number>>(() => new Set())
  const [mobileActiveChunks, setMobileActiveChunks] = useState<Record<string, boolean>>({})
  const [activeDesktopChunks, setActiveDesktopChunks] = useState<Record<string, boolean>>({})
  const [activeLightboxImageReady, setActiveLightboxImageReady] = useState(false)
  const lastLightboxIndexRef = useRef<number | null>(null)
  const mobileHeroScrollRef = useRef<HTMLDivElement | null>(null)
  const modalScrollRef = useRef<HTMLDivElement | null>(null)
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({})
  const chunkRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const chunkObserverRef = useRef<IntersectionObserver | null>(null)
  const desktopVisibleChunkKeysRef = useRef<Set<string>>(new Set())
  const mobileChunkRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const mobileChunkObserverRef = useRef<IntersectionObserver | null>(null)
  const mobileVisibleChunkKeysRef = useRef<Set<string>>(new Set())
  const sectionOffsetsRef = useRef<Map<string, number>>(new Map())
  const activeSectionSlugRef = useRef('')
  const activeSectionSyncTimerRef = useRef<number | null>(null)
  const activeSectionFrameRef = useRef<number | null>(null)
  const resizeFrameRef = useRef<number | null>(null)
  const tabsUiFrameRef = useRef<number | null>(null)
  const chunkActivationFrameRef = useRef<number | null>(null)
  const tabIndicatorRef = useRef<HTMLSpanElement | null>(null)
  const pendingScrollSlugRef = useRef<string | null>(null)
  const sectionTabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const sliderRef = useRef<HTMLDivElement | null>(null)
  const bodyScrollLockYRef = useRef(0)
  const bodyScrollLockStylesRef = useRef<{
    bodyOverflow: string
    bodyPosition: string
    bodyTop: string
    bodyLeft: string
    bodyRight: string
    bodyWidth: string
    htmlOverflow: string
  } | null>(null)
  const [canScrollTabsLeft, setCanScrollTabsLeft] = useState(false)
  const [canScrollTabsRight, setCanScrollTabsRight] = useState(false)
  const [tabIndicatorStyle, setTabIndicatorStyle] = useState<{ left: number; width: number }>({
    left: 0,
    width: 0,
  })

  const modalSections = useMemo(() => {
    if (sections.length > 0) {
      const normalizedSections = sections
        .map((section) => ({
          ...section,
          slug: normalizeCategorySlug(section.slug || section.name),
          images: section.images.map((image) => ({
            ...image,
            category: normalizeCategorySlug(image.category || section.slug || section.name),
          })),
        }))
        .filter((section) => section.images.length > 0)

      const categorizedImageKeys = new Set(
        normalizedSections.flatMap((section) =>
          section.images.flatMap((image) => [image.id, image.image_url].filter(Boolean))
        )
      )
      const uncategorizedImages = images.filter((image) => {
        return !categorizedImageKeys.has(image.id) && !categorizedImageKeys.has(image.image_url)
      })

      return [
        ...normalizedSections,
        ...(uncategorizedImages.length > 0
          ? [
            {
              id: 'uncategorized',
              slug: 'uncategorized',
              name: 'Uncategorized',
              maxImages: uncategorizedImages.length,
              images: uncategorizedImages.map((image) => ({
                ...image,
                category: 'uncategorized',
              })),
            },
          ]
          : []),
      ]
    }

    const categorizedImages = images.filter((image) => normalizeCategorySlug(image.category))
    const uniqueCategorySlugs = Array.from(
      new Set(categorizedImages.map((image) => normalizeCategorySlug(image.category)).filter(Boolean))
    )

    if (uniqueCategorySlugs.length > 1) {
      return uniqueCategorySlugs
        .map((slug) => {
          const sectionImages = images
            .filter((image) => normalizeCategorySlug(image.category) === slug)
            .map((image) => ({
              ...image,
              category: slug,
            }))

          return {
            id: slug,
            slug,
            name: slug
              .split('-')
              .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
              .join(' '),
            maxImages: sectionImages.length,
            images: sectionImages,
          }
        })
        .filter((section) => section.images.length > 0)
    }

    return [
      {
        id: 'gallery',
        slug: 'gallery',
        name: 'Gallery',
        maxImages: images.length,
        images: images.map((image) => ({
          ...image,
          category: 'gallery',
        })),
      },
    ]
  }, [images, sections])

  const hasMultipleSections = useMemo(() => modalSections.length > 1, [modalSections])
  const imageIndexById = useMemo(
    () =>
      images.reduce<Record<string, number>>((accumulator, image, index) => {
        accumulator[image.id] = index
        return accumulator
      }, {}),
    [images]
  )
  const mobileSectionChunksBySlug = useMemo(
    () =>
      modalSections.reduce<Record<string, GalleryChunk[]>>((accumulator, section) => {
        accumulator[section.slug] = buildSectionChunks(
          section.slug,
          section.images.length,
          MOBILE_SECTION_BATCH_SIZE
        )
        return accumulator
      }, {}),
    [modalSections]
  )
  const desktopSectionChunksBySlug = useMemo(
    () =>
      modalSections.reduce<Record<string, GalleryChunk[]>>((accumulator, section) => {
        accumulator[section.slug] = buildSectionChunks(
          section.slug,
          section.images.length,
          DESKTOP_CHUNK_SIZE
        )
        return accumulator
      }, {}),
    [modalSections]
  )
  const sectionChunksBySlug = isMobileViewport ? mobileSectionChunksBySlug : desktopSectionChunksBySlug
  const mobileChunkKeysBySection = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(mobileSectionChunksBySlug).map(([slug, chunks]) => [slug, chunks.map((chunk) => chunk.key)])
      ) as Record<string, string[]>,
    [mobileSectionChunksBySlug]
  )
  const desktopChunkKeysBySection = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(desktopSectionChunksBySlug).map(([slug, chunks]) => [slug, chunks.map((chunk) => chunk.key)])
      ) as Record<string, string[]>,
    [desktopSectionChunksBySlug]
  )

  const applyActiveSectionToTabs = useCallback((slug: string) => {
    activeSectionSlugRef.current = slug

    Object.entries(sectionTabRefs.current).forEach(([sectionSlug, button]) => {
      if (!button) return

      const isActive = sectionSlug === slug
      button.dataset.active = isActive ? 'true' : 'false'
      button.setAttribute('aria-selected', String(isActive))
    })

    const activeButton = sectionTabRefs.current[slug]
    const indicator = tabIndicatorRef.current

    if (activeButton && indicator) {
      indicator.style.width = `${activeButton.offsetWidth}px`
      indicator.style.transform = `translateX(${activeButton.offsetLeft}px)`
    }
  }, [])

  const scheduleActiveSectionSync = useCallback((slug: string) => {
    if (activeSectionSyncTimerRef.current) {
      window.clearTimeout(activeSectionSyncTimerRef.current)
    }

    activeSectionSyncTimerRef.current = window.setTimeout(() => {
      startTransition(() => {
        setActiveSectionSlug((prev) => (prev === slug ? prev : slug))
      })
    }, 150)
  }, [])

  const refreshSectionOffsets = useCallback(() => {
    const nextOffsets = new Map<string, number>()

    modalSections.forEach((section) => {
      const node = sectionRefs.current[section.slug]
      if (!node) return
      nextOffsets.set(section.slug, node.offsetTop)
    })

    sectionOffsetsRef.current = nextOffsets
  }, [modalSections])

  // Throttled version — safe to call from scroll handlers
  useEffect(() => {
    setIsMounted(true)
  }, [])

  useEffect(() => {
    if (!isMounted) return

    const mediaQuery = window.matchMedia('(max-width: 767px)')
    const updateViewport = () => setIsMobileViewport(mediaQuery.matches)

    updateViewport()
    mediaQuery.addEventListener('change', updateViewport)

    return () => mediaQuery.removeEventListener('change', updateViewport)
  }, [isMounted])

  useEffect(() => {
    setRequestedPreviewImages(new Set())
    setMobileHeroIndex(0)
  }, [images])

  const requestPreviewImage = useCallback((index: number) => {
    if (index < 0 || index >= images.length) return

    setRequestedPreviewImages((current) => {
      if (current.has(index)) return current
      const next = new Set(current)
      next.add(index)
      return next
    })
  }, [images.length])

  useEffect(() => {
    if (!isMounted || !images.length || isMobileViewport) return

    requestPreviewImage(0)

    const timer = window.setTimeout(() => {
      ;[1, 2, 3].forEach((index) => requestPreviewImage(index))
    }, 300)

    return () => window.clearTimeout(timer)
  }, [images.length, isMobileViewport, isMounted, requestPreviewImage])

  useEffect(() => {
    if (!isMobileViewport) return

    const container = mobileHeroScrollRef.current
    if (!container) return

    let frameId: number | null = null

    const updateActiveSlide = () => {
      frameId = null

      const slides = Array.from(container.querySelectorAll<HTMLElement>('[data-mobile-hero-slide]'))
      if (!slides.length) return

      const containerRect = container.getBoundingClientRect()
      const containerCenter = containerRect.left + containerRect.width / 2

      let closestIndex = 0
      let closestDistance = Number.POSITIVE_INFINITY

      slides.forEach((slide, index) => {
        const rect = slide.getBoundingClientRect()
        const slideCenter = rect.left + rect.width / 2
        const distance = Math.abs(slideCenter - containerCenter)

        if (distance < closestDistance) {
          closestDistance = distance
          closestIndex = index
        }
      })

      setMobileHeroIndex((current) => (current === closestIndex ? current : closestIndex))
    }

    const onScroll = () => {
      if (frameId !== null) return
      frameId = requestAnimationFrame(updateActiveSlide)
    }

    updateActiveSlide()
    container.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)

    return () => {
      if (frameId !== null) cancelAnimationFrame(frameId)
      container.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [images.length, isMobileViewport])

  /* ── Listen for "Where You'll Sleep" bedroom image clicks ── */
  useEffect(() => {
    const handleOpenGalleryWithImage = (e: Event) => {
      const { imageUrl, roomTitle } = (e as CustomEvent<{ imageUrl: string; roomTitle?: string }>).detail
      if (!imageUrl) return

      // Try to find the matching gallery section by room title → slug
      let targetSlug = ''

      if (roomTitle) {
        const titleSlug = normalizeCategorySlug(roomTitle)
        const matchedSection = modalSections.find((s) => s.slug === titleSlug)
        if (matchedSection) {
          targetSlug = matchedSection.slug
        }
      }

      // Fallback: find by image URL and use its category
      if (!targetSlug) {
        const matchedImage = images.find((img) => img.image_url === imageUrl)
        if (matchedImage?.category) {
          const categorySlug = normalizeCategorySlug(matchedImage.category)
          const matchedSection = modalSections.find((s) => s.slug === categorySlug)
          if (matchedSection) {
            targetSlug = matchedSection.slug
          }
        }
      }

      // Open gallery modal at the matched section (or first section as fallback)
      openGalleryModal(targetSlug || undefined)
    }

    window.addEventListener('openGalleryWithImage', handleOpenGalleryWithImage)
    return () => window.removeEventListener('openGalleryWithImage', handleOpenGalleryWithImage)
  }, [images, modalSections])

  useEffect(() => {
    if (!isMounted) return
    const isOpen = galleryModalOpen || singleImageViewOpen

    if (isOpen) {
      const { body, documentElement } = document

      if (!bodyScrollLockStylesRef.current) {
        bodyScrollLockYRef.current = window.scrollY
        bodyScrollLockStylesRef.current = {
          bodyOverflow: body.style.overflow,
          bodyPosition: body.style.position,
          bodyTop: body.style.top,
          bodyLeft: body.style.left,
          bodyRight: body.style.right,
          bodyWidth: body.style.width,
          htmlOverflow: documentElement.style.overflow,
        }
      }

      // iOS Safari is much more stable with fixed-body scroll locking than overflow-only locking.
      documentElement.style.overflow = 'hidden'
      body.style.overflow = 'hidden'
      body.style.position = 'fixed'
      body.style.top = `-${bodyScrollLockYRef.current}px`
      body.style.left = '0'
      body.style.right = '0'
      body.style.width = '100%'
    } else {
      const previousStyles = bodyScrollLockStylesRef.current
      if (previousStyles) {
        const { body, documentElement } = document
        body.style.overflow = previousStyles.bodyOverflow
        body.style.position = previousStyles.bodyPosition
        body.style.top = previousStyles.bodyTop
        body.style.left = previousStyles.bodyLeft
        body.style.right = previousStyles.bodyRight
        body.style.width = previousStyles.bodyWidth
        documentElement.style.overflow = previousStyles.htmlOverflow
        window.scrollTo(0, bodyScrollLockYRef.current)
        bodyScrollLockStylesRef.current = null
      }
    }

    return () => {
      const previousStyles = bodyScrollLockStylesRef.current
      if (!previousStyles) return

      const { body, documentElement } = document
      body.style.overflow = previousStyles.bodyOverflow
      body.style.position = previousStyles.bodyPosition
      body.style.top = previousStyles.bodyTop
      body.style.left = previousStyles.bodyLeft
      body.style.right = previousStyles.bodyRight
      body.style.width = previousStyles.bodyWidth
      documentElement.style.overflow = previousStyles.htmlOverflow
      window.scrollTo(0, bodyScrollLockYRef.current)
      bodyScrollLockStylesRef.current = null
    }
  }, [galleryModalOpen, singleImageViewOpen, isMounted])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (singleImageViewOpen) {
          closeSingleImageView()
        } else if (galleryModalOpen) {
          setGalleryModalOpen(false)
        }
      }

      if (singleImageViewOpen) {
        if (e.key === 'ArrowLeft') {
          showPreviousImage()
        } else if (e.key === 'ArrowRight') {
          showNextImage()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [singleImageViewOpen, galleryModalOpen, currentIndex, returnToGalleryOnClose])

  useEffect(() => {
    if (!singleImageViewOpen) {
      setActiveLightboxImageReady(false)
      lastLightboxIndexRef.current = null
      return
    }

    setActiveLightboxImageReady(false)
  }, [currentIndex, singleImageViewOpen])

  /* ── Keep the last, current, and next slides mounted in the lightbox ── */

  /* ── Mobile gallery initialization ── */
  useEffect(() => {
    if (!galleryModalOpen) {
      // Full cleanup on close to release memory
      setMobileActiveChunks({})
      setActiveDesktopChunks({})
      desktopVisibleChunkKeysRef.current.clear()
      mobileVisibleChunkKeysRef.current.clear()
      sectionOffsetsRef.current.clear()
      // Disconnect observers immediately on close
      chunkObserverRef.current?.disconnect()
      chunkObserverRef.current = null
      mobileChunkObserverRef.current?.disconnect()
      mobileChunkObserverRef.current = null
      return
    }

    if (!isMobileViewport) return

    setMobileActiveChunks({})
  }, [galleryModalOpen, isMobileViewport])

  /* ── Desktop chunk IntersectionObserver ── */
  useEffect(() => {
    if (!galleryModalOpen || isMobileViewport) {
      setActiveDesktopChunks({})
      chunkObserverRef.current?.disconnect()
      chunkObserverRef.current = null
      desktopVisibleChunkKeysRef.current.clear()
      if (chunkActivationFrameRef.current !== null) {
        cancelAnimationFrame(chunkActivationFrameRef.current)
        chunkActivationFrameRef.current = null
      }
      return
    }

    const container = modalScrollRef.current
    if (!container) return

    // Batch pending chunk updates and apply them in rAF to avoid mid-scroll setState storms
    let pendingUpdates: Record<string, boolean> = {}
    let rafId: number | null = null

    const flushUpdates = () => {
      rafId = null
      const snapshot = pendingUpdates
      pendingUpdates = {}

      Object.entries(snapshot).forEach(([key, visible]) => {
        if (visible) {
          desktopVisibleChunkKeysRef.current.add(key)
        } else {
          desktopVisibleChunkKeysRef.current.delete(key)
        }
      })

      const next: Record<string, boolean> = {}

      modalSections.forEach((section, sectionIndex) => {
        const chunkKeys = desktopChunkKeysBySection[section.slug] || []
        if (chunkKeys.length === 0) return

        const visibleIndexes = chunkKeys.reduce<number[]>((accumulator, key, chunkIndex) => {
          if (desktopVisibleChunkKeysRef.current.has(key)) {
            accumulator.push(chunkIndex)
          }
          return accumulator
        }, [])

        const anchorIndexes = visibleIndexes.length > 0 ? visibleIndexes : sectionIndex === 0 ? [0] : []

        anchorIndexes.forEach((anchorIndex) => {
          const start = Math.max(0, anchorIndex - DESKTOP_ACTIVE_CHUNK_RADIUS)
          const end = Math.min(chunkKeys.length - 1, anchorIndex + DESKTOP_ACTIVE_CHUNK_RADIUS)

          for (let chunkIndex = start; chunkIndex <= end; chunkIndex += 1) {
            next[chunkKeys[chunkIndex]] = true
          }
        })
      })

      setActiveDesktopChunks((current) => mergeActivatedChunkState(current, next))

      if (chunkActivationFrameRef.current !== null) {
        cancelAnimationFrame(chunkActivationFrameRef.current)
      }

      chunkActivationFrameRef.current = requestAnimationFrame(() => {
        chunkActivationFrameRef.current = null
        refreshSectionOffsets()
      })
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const key = (entry.target as HTMLDivElement).dataset.chunkKey
          if (!key) return
          pendingUpdates[key] = entry.isIntersecting
        })

        // Coalesce all entries into a single setState per animation frame
        if (rafId === null) {
          rafId = requestAnimationFrame(flushUpdates)
        }
      },
      {
        root: container,
        rootMargin: `${DESKTOP_CHUNK_PRELOAD_PX}px 0px`,
        threshold: 0,
      }
    )

    chunkObserverRef.current = observer

    Object.values(chunkRefs.current).forEach((node) => {
      if (node) observer.observe(node)
    })

    requestAnimationFrame(refreshSectionOffsets)

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      if (chunkActivationFrameRef.current !== null) {
        cancelAnimationFrame(chunkActivationFrameRef.current)
        chunkActivationFrameRef.current = null
      }
      observer.disconnect()
      chunkObserverRef.current = null
      desktopVisibleChunkKeysRef.current.clear()
    }
  }, [desktopChunkKeysBySection, galleryModalOpen, isMobileViewport, modalSections, refreshSectionOffsets])

  /* ── Mobile chunk virtualization ── */
  useEffect(() => {
    if (!galleryModalOpen || !isMobileViewport) {
      mobileChunkObserverRef.current?.disconnect()
      mobileChunkObserverRef.current = null
      mobileVisibleChunkKeysRef.current.clear()
      setMobileActiveChunks({})
      return
    }

    const container = modalScrollRef.current
    if (!container) return

    let pendingUpdates: Record<string, boolean> = {}
    let rafId: number | null = null

    const flushUpdates = () => {
      rafId = null
      const snapshot = pendingUpdates
      pendingUpdates = {}

      Object.entries(snapshot).forEach(([key, visible]) => {
        if (visible) {
          mobileVisibleChunkKeysRef.current.add(key)
        } else {
          mobileVisibleChunkKeysRef.current.delete(key)
        }
      })

      const next: Record<string, boolean> = {}

      modalSections.forEach((section, sectionIndex) => {
        const chunkKeys = mobileChunkKeysBySection[section.slug] || []
        if (chunkKeys.length === 0) return

        if (sectionIndex === 0) {
          for (let chunkIndex = 0; chunkIndex < Math.min(MOBILE_PINNED_TOP_CHUNKS, chunkKeys.length); chunkIndex += 1) {
            next[chunkKeys[chunkIndex]] = true
          }
        }

        const visibleIndexes = chunkKeys.reduce<number[]>((accumulator, key, chunkIndex) => {
          if (mobileVisibleChunkKeysRef.current.has(key)) {
            accumulator.push(chunkIndex)
          }
          return accumulator
        }, [])

        const anchorIndexes = visibleIndexes.length > 0 ? visibleIndexes : sectionIndex === 0 ? [0] : []

        anchorIndexes.forEach((anchorIndex) => {
          const start = Math.max(0, anchorIndex - MOBILE_ACTIVE_CHUNK_RADIUS)
          const end = Math.min(chunkKeys.length - 1, anchorIndex + MOBILE_ACTIVE_CHUNK_RADIUS)

          for (let chunkIndex = start; chunkIndex <= end; chunkIndex += 1) {
            next[chunkKeys[chunkIndex]] = true
          }
        })
      })

      setMobileActiveChunks((current) => mergeActivatedChunkState(current, next))
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const key = (entry.target as HTMLDivElement).dataset.chunkKey
          if (!key) return
          pendingUpdates[key] = entry.isIntersecting
        })

        if (rafId === null) {
          rafId = requestAnimationFrame(flushUpdates)
        }
      },
      {
        root: container,
        rootMargin: `${MOBILE_CHUNK_PRELOAD_PX}px 0px`,
        threshold: 0,
      }
    )

    mobileChunkObserverRef.current = observer

    Object.values(mobileChunkRefs.current).forEach((node) => {
      if (node) observer.observe(node)
    })

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      observer.disconnect()
      mobileChunkObserverRef.current = null
      mobileVisibleChunkKeysRef.current.clear()
    }
  }, [galleryModalOpen, isMobileViewport, modalSections, mobileChunkKeysBySection, sectionChunksBySlug])

  /* ── Desktop scroll → active section tracking ── */
  useEffect(() => {
    if (isMobileViewport) return
    if (!galleryModalOpen) return

    const container = modalScrollRef.current
    if (!container) return

    const runPendingScroll = () => {
      const pendingSlug = pendingScrollSlugRef.current
      if (!pendingSlug) return

      const target = sectionRefs.current[pendingSlug]

      if (!target) return

      container.scrollTo({
        top: Math.max(0, target.offsetTop - 120),
        behavior: 'auto',
      })
      pendingScrollSlugRef.current = null
    }

    const updateActiveSection = () => {
      const threshold = 160
      let currentSlug = modalSections[0]?.slug || ''
      const currentScrollTop = container.scrollTop

      sectionOffsetsRef.current.forEach((offsetTop, slug) => {
        if (offsetTop - threshold <= currentScrollTop) {
          currentSlug = slug
        }
      })

      if (currentSlug !== activeSectionSlugRef.current) {
        applyActiveSectionToTabs(currentSlug)
        scheduleActiveSectionSync(currentSlug)
      }
    }

    const onScroll = () => {
      if (activeSectionFrameRef.current !== null) return

      activeSectionFrameRef.current = requestAnimationFrame(() => {
        activeSectionFrameRef.current = null
        updateActiveSection()
      })
    }

    const frame = requestAnimationFrame(() => {
      runPendingScroll()
      refreshSectionOffsets()
      updateActiveSection()
    })

    container.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      if (activeSectionFrameRef.current !== null) {
        cancelAnimationFrame(activeSectionFrameRef.current)
        activeSectionFrameRef.current = null
      }
      cancelAnimationFrame(frame)
      container.removeEventListener('scroll', onScroll)
    }
  }, [galleryModalOpen, modalSections, isMobileViewport, applyActiveSectionToTabs, scheduleActiveSectionSync, refreshSectionOffsets])

  useEffect(() => {
    if (!galleryModalOpen) return

    const handleResize = () => {
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current)
      }

      resizeFrameRef.current = requestAnimationFrame(() => {
        resizeFrameRef.current = null
        refreshSectionOffsets()
        applyActiveSectionToTabs(activeSectionSlugRef.current || modalSections[0]?.slug || '')
      })
    }

    window.addEventListener('resize', handleResize, { passive: true })
    return () => {
      if (resizeFrameRef.current !== null) {
        cancelAnimationFrame(resizeFrameRef.current)
        resizeFrameRef.current = null
      }
      window.removeEventListener('resize', handleResize)
    }
  }, [galleryModalOpen, modalSections, refreshSectionOffsets, applyActiveSectionToTabs])

  const closeSingleImageView = () => {
    const shouldReturnToGallery = returnToGalleryOnClose
    const fallbackSlug = activeSectionSlugRef.current || modalSections[0]?.slug || ''
    const currentImageSlug = normalizeCategorySlug(images[currentIndex]?.category) || fallbackSlug

    setSingleImageViewOpen(false)
    setReturnToGalleryOnClose(false)

    if (!shouldReturnToGallery) {
      lightboxTriggerRef.current?.focus({ preventScroll: true })
      return
    }

    pendingScrollSlugRef.current = currentImageSlug
    applyActiveSectionToTabs(currentImageSlug)
    startTransition(() => {
      setActiveSectionSlug(currentImageSlug)
      setGalleryModalOpen(true)
    })
  }

  const openImageView = (index: number, trigger?: HTMLElement) => {
    lightboxTriggerRef.current = trigger || (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    const imageCategory = normalizeCategorySlug(images[index]?.category)
    if (imageCategory) {
      startTransition(() => {
        setActiveSectionSlug(imageCategory)
      })
    }
    lastLightboxIndexRef.current = null
    setCurrentIndex(index)
    setReturnToGalleryOnClose(galleryModalOpen)
    setSingleImageViewOpen(true)
    setGalleryModalOpen(false)
    trackGalleryViewed(propertyTitle, propertyId)
  }

  useEffect(() => {
    if (singleImageViewOpen) lightboxCloseRef.current?.focus({ preventScroll: true })
  }, [singleImageViewOpen])

  const openGalleryModal = (targetSlug?: string) => {
    const nextSlug = targetSlug || modalSections[0]?.slug || ''

    pendingScrollSlugRef.current = nextSlug
    applyActiveSectionToTabs(nextSlug)
    startTransition(() => {
      setActiveSectionSlug(nextSlug)
      setGalleryModalOpen(true)
    })
    trackGalleryViewed(propertyTitle, propertyId)
  }

  const showPreviousImage = () => {
    setCurrentIndex((prev) => {
      lastLightboxIndexRef.current = prev
      return (prev - 1 + images.length) % images.length
    })
  }

  const showNextImage = () => {
    setCurrentIndex((prev) => {
      lastLightboxIndexRef.current = prev
      return (prev + 1) % images.length
    })
  }

  const scrollToSection = (slug: string) => {
    applyActiveSectionToTabs(slug)
    scheduleActiveSectionSync(slug)

    startTransition(() => {
      setActiveSectionSlug(slug)
    })

    const container = modalScrollRef.current
    const target = sectionRefs.current[slug]
    if (!container || !target) return

    container.scrollTo({
      top: Math.max(0, target.offsetTop - 120),
      behavior: isMobileViewport ? 'auto' : 'smooth',
    })
  }

  useEffect(() => {
    if (!galleryModalOpen || isMobileViewport) return

    const activeButton = sectionTabRefs.current[activeSectionSlug]
    activeButton?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    })
  }, [activeSectionSlug, galleryModalOpen, isMobileViewport])

  useEffect(() => {
    if (!galleryModalOpen) return

    const nextSlug = activeSectionSlug || modalSections[0]?.slug || ''
    if (!nextSlug) return

    if (resizeFrameRef.current !== null) {
      cancelAnimationFrame(resizeFrameRef.current)
    }

    resizeFrameRef.current = requestAnimationFrame(() => {
      resizeFrameRef.current = null
      applyActiveSectionToTabs(nextSlug)
      refreshSectionOffsets()
    })
  }, [activeSectionSlug, galleryModalOpen, modalSections, applyActiveSectionToTabs, refreshSectionOffsets])

  useEffect(() => {
    return () => {
      if (activeSectionSyncTimerRef.current) {
        window.clearTimeout(activeSectionSyncTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!galleryModalOpen || isMobileViewport || !hasMultipleSections) return

    const slider = sliderRef.current

    if (!slider) return

    const updateTabsUI = () => {
      const maxScrollLeft = Math.max(0, slider.scrollWidth - slider.clientWidth)
      setCanScrollTabsLeft(slider.scrollLeft > 4)
      setCanScrollTabsRight(slider.scrollLeft < maxScrollLeft - 4)

      const activeButton =
        sectionTabRefs.current[activeSectionSlug] || sectionTabRefs.current[modalSections[0]?.slug || '']
      if (!activeButton) return

      setTabIndicatorStyle({
        left: activeButton.offsetLeft,
        width: activeButton.offsetWidth,
      })
    }

    const scheduleTabsUI = () => {
      if (tabsUiFrameRef.current !== null) return

      tabsUiFrameRef.current = requestAnimationFrame(() => {
        tabsUiFrameRef.current = null
        updateTabsUI()
      })
    }

    updateTabsUI()
    slider.addEventListener('scroll', scheduleTabsUI, { passive: true })
    window.addEventListener('resize', scheduleTabsUI, { passive: true })

    return () => {
      if (tabsUiFrameRef.current !== null) {
        cancelAnimationFrame(tabsUiFrameRef.current)
        tabsUiFrameRef.current = null
      }
      slider.removeEventListener('scroll', scheduleTabsUI)
      window.removeEventListener('resize', scheduleTabsUI)
    }
  }, [activeSectionSlug, galleryModalOpen, hasMultipleSections, isMobileViewport, modalSections])

  const scrollTabsBy = (direction: 'left' | 'right') => {
    const slider = sliderRef.current
    if (!slider) return

    slider.scrollBy({
      left: direction === 'left' ? -320 : 320,
      behavior: 'smooth',
    })
  }

  const bufferedLightboxIndexes = useMemo(() => {
    if (!singleImageViewOpen || images.length === 0) return []

    const indexes: number[] = []
    const seen = new Set<number>()
    const pushIndex = (index: number | null) => {
      if (index == null || index < 0 || index >= images.length || seen.has(index)) return
      seen.add(index)
      indexes.push(index)
    }

    pushIndex(lastLightboxIndexRef.current)
    pushIndex(currentIndex)

    const forwardCount = activeLightboxImageReady
      ? Math.min(LIGHTBOX_FORWARD_PREFETCH_COUNT, images.length - 1)
      : Math.min(1, images.length - 1)

    for (let offset = 1; offset <= forwardCount; offset += 1) {
      pushIndex((currentIndex + offset) % images.length)
    }

    return indexes
  }, [activeLightboxImageReady, currentIndex, images.length, singleImageViewOpen])

  if (!images || images.length === 0) {
    return (
      <div className="aspect-video bg-gray-200 rounded-lg flex items-center justify-center">
        <p className="text-gray-500">No images available</p>
      </div>
    )
  }

  return (
    <>
      <div className="property-gallery">
        {/* ── Mobile hero slider ── */}
        <div className="relative mb-5 lg:hidden">
          {isMounted && isMobileViewport ? (
            <>
              <div
                ref={mobileHeroScrollRef}
                className="relative -mx-4 md:-mx-8 overflow-x-auto scrollbar-hide snap-x snap-mandatory scroll-smooth overscroll-x-contain scroll-px-5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden lg:mx-0"
              >
                <div className="flex w-fit items-start self-stretch gap-2 px-4 md:px-8">
              {images.slice(0, Math.min(images.length, 3)).map((image, index) => (
                <div
                  key={image.id}
                  data-mobile-hero-slide
                  className="relative my-2 h-[92vw] max-h-[48svh] w-[89vw] shrink-0 snap-start"
                >
                  <button
                    type="button"
                    onClick={(event) => openImageView(index, event.currentTarget)}
                    aria-label={"Open photo " + (index + 1) + " full screen"}
                    className="relative h-full w-full border-none bg-transparent p-0"
                  >
                    <Image
                      src={getSupabaseTransformedImageUrl(image.image_url, {
                        width: index === 0 ? MOBILE_HERO_PRIMARY_WIDTH : MOBILE_HERO_SECONDARY_WIDTH,
                        quality: index === 0 ? MOBILE_HERO_QUALITY : MOBILE_HERO_SECONDARY_QUALITY,
                      })}
                      alt={image.alt_text || `${propertyTitle} view ${index + 1}`}
                      fill
                      className="h-full w-full object-cover rounded-xl shadow-[0_4px_8px_0px_rgba(0,0,0,0.16)]"
                      sizes="(max-width: 768px) 82vw, 560px"
                      priority={index === 0}
                      loading={index === 0 ? 'eager' : 'lazy'}
                      quality={index === 0 ? MOBILE_HERO_QUALITY : MOBILE_HERO_SECONDARY_QUALITY}
                      placeholder="blur"
                      blurDataURL={GALLERY_BLUR_DATA_URL}
                      fadeInDurationMs={MOBILE_IMAGE_FADE_IN_MS}
                      fetchPriority={index === 0 ? 'high' : 'low'}
                      decoding="async"
                    />
                    <span aria-hidden="true" className="absolute bottom-3 left-3 bg-black/70 px-3 py-1.5 text-xs font-medium text-white">Full screen</span>
                  </button>
                </div>
              ))}

              {images.length > 3 && (
                <div
                  data-mobile-hero-slide
                  className="relative my-2 h-[92vw] max-h-[48svh] w-[89vw] shrink-0 snap-start"
                >
                  <button
                    type="button"
                    onClick={() => openGalleryModal()}
                    className="relative h-full w-full overflow-hidden rounded-xl border-none p-0"
                  >
                    <Image
                      src={getSupabaseTransformedImageUrl(images[3].image_url, {
                        width: MOBILE_HERO_SECONDARY_WIDTH,
                        quality: MOBILE_HERO_SECONDARY_QUALITY,
                      })}
                      alt="Gallery preview"
                      fill
                      className="w-full h-full object-cover"
                      sizes="(max-width: 768px) 82vw, 520px"
                      loading="lazy"
                      quality={MOBILE_HERO_SECONDARY_QUALITY}
                      placeholder="blur"
                      blurDataURL={GALLERY_BLUR_DATA_URL}
                      fadeInDurationMs={MOBILE_IMAGE_FADE_IN_MS}
                      fetchPriority="low"
                      decoding="async"
                    />
                    <div className="absolute inset-0 z-10 rounded-xl bg-black/50" />
                    <div className="absolute inset-0 z-20 flex items-center justify-center">
                      <span className="inline-flex items-center justify-center rounded-full bg-gold px-4 py-2.5 text-sm font-medium text-white shadow-lg">
                        View all {images.length} photos
                      </span>
                    </div>
                  </button>
                </div>
              )}
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between gap-3 text-sm text-dark/75">
                <span>Photo {Math.min(mobileHeroIndex + 1, images.length)} of {images.length}</span>
                {images.length > 1 && (
                  <button type="button" onClick={() => openGalleryModal()} className="min-h-10 border border-dark/15 bg-white px-3 font-semibold text-dark hover:border-gold">
                    All photos
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="-mx-5 px-5">
              <div className="my-2 h-[92vw] max-h-[48svh] rounded-xl bg-gray-100 shadow-[0_4px_8px_0px_rgba(0,0,0,0.08)]" />
            </div>
          )}
        </div>

        {/* ── Desktop hero grid ── */}
        <div className="hidden lg:grid grid-cols-[7fr_5fr] gap-3 w-full mb-6">
          <div className="relative min-h-[520px] overflow-hidden rounded-[1.1rem]">
            <button
              type="button"
              onClick={() => openImageView(0)}
              onMouseEnter={() => requestPreviewImage(0)}
              className="w-full h-full"
            >
              {requestedPreviewImages.has(0) ? (
                <Image
                  src={getSupabaseTransformedImageUrl(images[0].image_url, {
                    width: DESKTOP_HERO_PRIMARY_WIDTH,
                    quality: DESKTOP_HERO_QUALITY,
                  })}
                  alt={images[0].alt_text || `${propertyTitle} main view`}
                  fill
                  className="object-cover rounded-[1.1rem] shadow-[0_10px_28px_-10px_rgba(0,0,0,0.35)] transition-transform duration-500 hover:scale-[1.02]"
                  sizes="(max-width: 1280px) 66vw, 900px"
                  priority
                  quality={DESKTOP_HERO_QUALITY}
                  placeholder="empty"
                  fadeInDurationMs={180}
                  fetchPriority="high"
                />
              ) : (
                <div className="h-full w-full rounded-[1.1rem] bg-gray-100" />
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 relative">
            {images.slice(1, 5).map((image, index) => (
              <button
                key={image.id}
                type="button"
                className="relative aspect-square overflow-hidden rounded-[1rem]"
                onClick={() => openImageView(index + 1)}
                onMouseEnter={() => requestPreviewImage(index + 1)}
              >
                {requestedPreviewImages.has(index + 1) ? (
                  <Image
                    src={getSupabaseTransformedImageUrl(image.image_url, {
                      width: DESKTOP_HERO_SECONDARY_WIDTH,
                      quality: DESKTOP_HERO_SECONDARY_QUALITY,
                    })}
                    alt={image.alt_text || `${propertyTitle} view ${index + 2}`}
                    fill
                    className="object-cover rounded-[1rem] shadow-[0_10px_28px_-10px_rgba(0,0,0,0.35)] transition-transform duration-500 hover:scale-[1.04]"
                    sizes="(max-width: 1280px) 25vw, 360px"
                    loading={index === 0 ? 'eager' : 'lazy'}
                    quality={DESKTOP_HERO_SECONDARY_QUALITY}
                    placeholder="empty"
                    fadeInDurationMs={180}
                    fetchPriority={index === 0 ? 'high' : 'low'}
                  />
                ) : (
                  <div className="h-full w-full rounded-[1rem] bg-gray-100" />
                )}
              </button>
            ))}

            {images.length > 5 && (
              <div className="absolute bottom-4 right-4">
                <button
                  type="button"
                  onClick={() => openGalleryModal()}
                  onMouseEnter={() => requestPreviewImage(4)}
                  className="inline-flex items-center justify-center rounded-full border border-gold/30 bg-dark/85 px-5 py-3 text-sm font-medium text-white shadow-xl backdrop-blur-md transition-all duration-300 hover:border-gold hover:bg-gold hover:text-white"
                >
                  Show all photos
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ══════════════ GALLERY MODAL ══════════════ */}
      {isMounted && galleryModalOpen && createPortal(
        <div className="fixed inset-0 z-[100] bg-[#f7f3ec] text-dark transition-opacity duration-500">
          {/* Desktop header */}
          <div className="hidden lg:block border-b border-dark/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.92),rgba(247,243,236,0.96))] backdrop-blur-md">
            <div className="mx-auto grid max-w-[1832px] grid-cols-[1fr_auto_1fr] items-center gap-4 px-6 py-5 lg:px-8 2xl:px-12">
              <div className="flex items-center justify-start">
                <button
                  type="button"
                  onClick={() => setGalleryModalOpen(false)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-dark/10 bg-white text-dark shadow-sm transition-all duration-300 hover:border-gold/40 hover:bg-gold/10 hover:text-gold"
                  aria-label="Close gallery"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                  </svg>
                </button>
              </div>

              <h2 className="truncate text-center text-xl font-medium text-dark">{propertyTitle}</h2>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setGalleryModalOpen(false)}
                  className="inline-flex items-center justify-center rounded-full border border-gold/30 bg-gold px-5 py-3 text-sm font-medium text-white shadow-lg transition-all duration-300 hover:bg-[#967d5d]"
                >
                  Back to Stay
                </button>
              </div>
            </div>
          </div>

          {/* Mobile header */}
          <div className="block lg:hidden border-b border-dark/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.94),rgba(247,243,236,0.98))]">
            <div className="flex items-center gap-3 px-5 py-4">
              <button
                type="button"
                onClick={() => setGalleryModalOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-dark/10 bg-white text-dark shadow-sm"
                aria-label="Close gallery"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" className="h-4 w-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                </svg>
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-medium text-dark">{propertyTitle}</h2>
                <p className="text-xs text-dark/55">{images.length} photos</p>
              </div>
            </div>
          </div>

          <div
            className="relative mx-auto grid h-[calc(100dvh-74px)] w-full max-w-[calc(1210px+2rem)] animate-fade-in grid-rows-[auto_1fr] px-4 lg:h-[calc(100dvh-5rem)] lg:max-w-[calc(1210px+3rem)] lg:px-6 xl:max-w-[calc(1210px+4rem)] xl:px-8 3xl:max-w-[calc(1210px+6rem)] 3xl:px-12"
          >
            {hasMultipleSections && (
              <div className="sticky top-0 z-30 mb-0 flex w-full flex-none overflow-hidden border-b border-dark/8 bg-[linear-gradient(180deg,rgba(247,243,236,0.98),rgba(247,243,236,0.95))] pb-2 pt-2.5 backdrop-blur-sm lg:-mx-6 lg:mb-1 lg:w-[calc(100%+3rem)] lg:border-b-0 lg:bg-[linear-gradient(180deg,rgba(247,243,236,0.97),rgba(247,243,236,0.94))] lg:px-6 lg:pt-4 lg:backdrop-blur-md xl:-mx-8 xl:w-[calc(100%+4rem)] xl:px-8 3xl:-mx-12 3xl:w-[calc(100%+6rem)] 3xl:px-12">
                <div className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-8 bg-[linear-gradient(90deg,rgba(247,243,236,0.5),rgba(247,243,236,0))] lg:block" />
                <div className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden w-8 bg-[linear-gradient(270deg,rgba(247,243,236,0.5),rgba(247,243,236,0))] lg:block" />

                <div
                  data-role="prev"
                  className={`absolute left-3 top-1/2 z-20 hidden -translate-y-1/2 lg:block xl:left-4 ${canScrollTabsLeft ? 'opacity-100' : 'pointer-events-none opacity-0'
                    }`}
                >
                  <button
                    type="button"
                    aria-label="Show previous"
                    onClick={() => scrollTabsBy('left')}
                    disabled={!canScrollTabsLeft}
                    className="group inline-flex h-8 w-8 items-center justify-center rounded-full border border-dark/10 bg-white/96 text-dark shadow-[0_10px_30px_-18px_rgba(34,41,51,0.45)] backdrop-blur transition-all duration-300 hover:border-gold/40 hover:bg-white hover:text-gold disabled:pointer-events-none"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" className="size-4 transition-transform duration-300 group-hover:scale-110">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                    </svg>
                  </button>
                </div>

                <div
                  ref={sliderRef}
                  data-role="slider"
                  className="scrollbar-hide z-0 flex h-full w-full items-stretch gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain overscroll-y-none px-0.5 snap-x snap-mandatory touch-pan-x scroll-px-0 scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden lg:gap-3 lg:px-0"
                >
                  <div data-orientation="horizontal" data-activation-direction="none" data-slot="tabs" className="flex flex-col">
                    <div
                      data-orientation="horizontal"
                      data-activation-direction="none"
                      role="tablist"
                      data-slot="tabs-list"
                      className="relative inline-flex min-w-max items-center gap-4 pr-4 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-dark/8 lg:gap-7 lg:pr-0 lg:after:hidden"
                    >
                      {modalSections.map((section) => (
                        <button
                          key={section.id}
                          ref={(node) => {
                            sectionTabRefs.current[section.slug] = node
                          }}
                          data-active={activeSectionSlug === section.slug ? 'true' : 'false'}
                          type="button"
                          data-orientation="horizontal"
                          role="tab"
                          aria-selected={activeSectionSlug === section.slug}
                          onClick={() => scrollToSection(section.slug)}
                          data-slot="tabs-trigger"
                          className="-mb-px inline-flex h-9 whitespace-nowrap rounded-none border-b-2 border-transparent px-0 py-2.5 text-[14px] font-medium tracking-[-0.01em] text-dark/42 transition-colors hover:text-dark/78 data-[active=true]:border-gold data-[active=true]:text-dark lg:h-10 lg:py-3 lg:text-[15px]"
                        >
                          <span className="px-0">{section.name}</span>
                        </button>
                      ))}

                      <span
                        ref={tabIndicatorRef}
                        aria-hidden="true"
                        className="absolute bottom-0 h-0.5 bg-gold transition-all duration-200 ease-in-out"
                        style={{
                          width: `${tabIndicatorStyle.width}px`,
                          transform: `translateX(${tabIndicatorStyle.left}px)`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div
                  data-role="next"
                  className={`absolute right-3 top-1/2 z-20 hidden -translate-y-1/2 lg:block xl:right-4 ${canScrollTabsRight ? 'opacity-100' : 'pointer-events-none opacity-0'
                    }`}
                >
                  <button
                    type="button"
                    aria-label="Show next"
                    onClick={() => scrollTabsBy('right')}
                    disabled={!canScrollTabsRight}
                    className="group inline-flex h-8 w-8 items-center justify-center rounded-full border border-dark/10 bg-white/96 text-dark shadow-[0_10px_30px_-18px_rgba(34,41,51,0.45)] backdrop-blur transition-all duration-300 hover:border-gold/40 hover:bg-white hover:text-gold disabled:pointer-events-none"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor" className="size-4 transition-transform duration-300 group-hover:scale-110">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </button>
                </div>
              </div>
            )}

            {/* ── Scrollable gallery body ── */}
            <div
              ref={modalScrollRef}
              data-role="gallery-scroll"
              className="scrollbar-hide w-full flex-1 overflow-y-auto overscroll-y-contain touch-pan-y scroll-pt-24 pt-4 pb-24 lg:scroll-pt-32 lg:pt-7 lg:pb-[50vh] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              <ul className="space-y-9 lg:space-y-14">
                {modalSections.map((section) => (
                  <li
                    key={section.id}
                    data-room-line={section.slug}
                    id={`gallery-section-${section.slug}`}
                    ref={(node) => {
                      sectionRefs.current[section.slug] = node
                    }}
                    className="relative w-full lg:grid lg:grid-cols-8 lg:gap-8"
                  >
                    <div className="mb-3 pr-2 lg:col-span-2 lg:mb-0 lg:pr-10">
                      <h3 className="text-[1.15rem] font-medium tracking-[-0.02em] text-dark lg:pt-1 lg:text-[1.35rem]">
                        {hasMultipleSections ? section.name : 'Gallery'}
                      </h3>
                    </div>

                    {isMobileViewport ? (
                      /* ── Mobile: progressive loading with hard cap ── */
                      <div className="space-y-2.5 lg:col-span-6">
                        {(sectionChunksBySlug[section.slug] || []).map((chunk) => {
                            const isChunkActive =
                              mobileActiveChunks[chunk.key] ??
                              (section.slug === modalSections[0]?.slug
                                ? chunk.chunkIndex < MOBILE_PINNED_TOP_CHUNKS
                                : chunk.chunkIndex === 0)

                            return (
                              <div
                                key={chunk.key}
                                ref={(node) => {
                                  const previousNode = mobileChunkRefs.current[chunk.key]
                                  if (previousNode && previousNode !== node) {
                                    mobileChunkObserverRef.current?.unobserve(previousNode)
                                  }
                                  mobileChunkRefs.current[chunk.key] = node
                                  if (node) {
                                    node.dataset.chunkKey = chunk.key
                                    mobileChunkObserverRef.current?.observe(node)
                                  }
                                }}
                                className="w-full"
                                data-chunk-key={chunk.key}
                                style={{ minHeight: isChunkActive ? undefined : chunk.intrinsicSize }}
                              >
                                {isChunkActive ? (
                                  <ul className="grid w-full grid-cols-2 gap-2.5">
                                    {section.images.slice(chunk.start, chunk.end).map((image, chunkOffset) => {
                                      const index = chunk.start + chunkOffset
                                      const displayIndex = imageIndexById[image.id] ?? 0

                                      return (
                                        <li
                                          key={image.id}
                                          className={`relative overflow-hidden rounded-[0.9rem] bg-gray-100 ${getSectionTileClasses(index, section.images.length, true)}`}
                                        >
                                          <button
                                            type="button"
                                            aria-label={`${section.name} photo ${index + 1}, open full view`}
                                            className="absolute inset-0 overflow-hidden rounded-[0.9rem] bg-gray-100 group"
                                            onClick={() => openImageView(displayIndex)}
                                          >
                                            <GalleryImage
                                              src={image.image_url}
                                              alt={image.alt_text || `${section.name} ${index + 1}`}
                                              sizes={getSectionTileSizes(index, section.images.length, true)}
                                              sourceWidth={getSectionTileWidth(index, section.images.length, true)}
                                              loading={chunk.chunkIndex === 0 && chunkOffset < 2 ? 'eager' : 'lazy'}
                                              fetchPriority={chunk.chunkIndex === 0 && chunkOffset === 0 ? 'high' : 'low'}
                                              quality={MOBILE_GALLERY_THUMB_QUALITY}
                                              placeholder="empty"
                                              fadeInDurationMs={MOBILE_IMAGE_FADE_IN_MS}
                                              className="h-full w-full object-cover"
                                            />
                                            <div className="absolute inset-0 rounded-[0.9rem] ring-1 ring-dark/8 shadow-[0_14px_28px_-24px_rgba(34,41,51,0.32)]" />
                                          </button>
                                        </li>
                                      )
                                    })}
                                  </ul>
                                ) : (
                                  <GalleryChunkPlaceholder intrinsicSize={chunk.intrinsicSize} />
                                )}
                              </div>
                            )
                          })}
                      </div>
                    ) : (
                      /* ── Desktop: chunked virtualization ── */
                      <div className="space-y-3 lg:col-span-6">
                        {(sectionChunksBySlug[section.slug] || []).map((chunk) => {
                          const isChunkActive = activeDesktopChunks[chunk.key] ?? chunk.chunkIndex === 0

                          return (
                            <div
                              key={chunk.key}
                              ref={(node) => {
                                const previousNode = chunkRefs.current[chunk.key]
                                if (previousNode && previousNode !== node) {
                                  chunkObserverRef.current?.unobserve(previousNode)
                                }
                                chunkRefs.current[chunk.key] = node
                                if (node) {
                                  node.dataset.chunkKey = chunk.key
                                  chunkObserverRef.current?.observe(node)
                                }
                              }}
                              className="w-full"
                              data-chunk-key={chunk.key}
                              style={{
                                // Avoid contentVisibility on iOS — causes crashes & reflow bugs
                                // Use minHeight as a stable placeholder instead
                                minHeight: isChunkActive ? undefined : chunk.intrinsicSize,
                              }}
                            >
                              {isChunkActive ? (
                                <ul className="grid w-full grid-cols-2 gap-3">
                                  {section.images.slice(chunk.start, chunk.end).map((image, chunkOffset) => {
                                    const index = chunk.start + chunkOffset
                                    const displayIndex = imageIndexById[image.id] ?? 0

                                    return (
                                      <li
                                        key={image.id}
                                        className={`relative overflow-hidden rounded-[1rem] ${getSectionTileClasses(index, section.images.length)}`}
                                      >
                                        <button
                                          type="button"
                                          aria-label={`${section.name} photo ${index + 1}, open full view`}
                                          className="absolute inset-0 overflow-hidden rounded-[1rem] group"
                                          onClick={() => openImageView(displayIndex)}
                                        >
                                            <GalleryImage
                                              src={image.image_url}
                                              alt={image.alt_text || `${section.name} ${index + 1}`}
                                              sizes={getSectionTileSizes(index, section.images.length)}
                                              sourceWidth={getSectionTileWidth(index, section.images.length)}
                                              quality={DESKTOP_GALLERY_THUMB_QUALITY}
                                              className="h-full w-full object-cover"
                                            />
                                          <div className="absolute inset-0 rounded-[1rem] ring-1 ring-dark/8 shadow-[0_18px_45px_-28px_rgba(34,41,51,0.38)]" />
                                        </button>
                                      </li>
                                    )
                                  })}
                                </ul>
                              ) : (
                                <GalleryChunkPlaceholder intrinsicSize={chunk.intrinsicSize} />
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ══════════════ SINGLE IMAGE VIEWER ══════════════ */}
      {isMounted && singleImageViewOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={propertyTitle + ' photos'}
          className="fixed inset-0 z-[110] bg-black/95"
          onKeyDown={(event) => {
            if (event.key !== 'Tab') return
            const controls = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
            if (event.shiftKey && document.activeElement === controls[0]) {
              event.preventDefault()
              controls.at(-1)?.focus()
            } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
              event.preventDefault()
              controls[0]?.focus()
            }
          }}
          onTouchStart={(e) => {
            const touch = e.touches[0]
            ;(e.currentTarget as HTMLDivElement).dataset.touchStartX = String(touch.clientX)
          }}
          onTouchEnd={(e) => {
            const startX = Number((e.currentTarget as HTMLDivElement).dataset.touchStartX || 0)
            const endX = e.changedTouches[0].clientX
            const diff = startX - endX
            if (Math.abs(diff) > 50) {
              diff > 0 ? showNextImage() : showPreviousImage()
            }
          }}
        >
          <span aria-live="polite" className="pointer-events-none absolute inset-x-16 top-[max(1rem,env(safe-area-inset-top))] z-10 text-center text-sm text-white">
            {currentIndex + 1} / {images.length}
          </span>
          <button
            type="button"
            ref={lightboxCloseRef}
            aria-label="Close full-screen photo"
            onClick={closeSingleImageView}
            className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3 md:right-6 bg-black/70 hover:bg-gold/90 transition-all duration-300 text-white p-3 flex items-center justify-center z-10 shadow-lg hover:shadow-xl group"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
              className="w-6 h-6 md:w-7 md:h-7 group-hover:rotate-90 transition-transform duration-300"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Previous photo"
            onClick={showPreviousImage}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-white hover:text-gold transition-colors bg-black/40 hover:bg-black/60 flex size-11 items-center justify-center z-10"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
              className="w-6 h-6 md:w-8 md:h-8"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
            </svg>
          </button>

          <button
            type="button"
            aria-label="Next photo"
            onClick={showNextImage}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-white hover:text-gold transition-colors bg-black/40 hover:bg-black/60 flex size-11 items-center justify-center z-10"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
              className="w-6 h-6 md:w-8 md:h-8"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
            </svg>
          </button>

          <div
            className="absolute inset-0 flex items-center justify-center px-0 pt-12 pb-5 md:p-8"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                closeSingleImageView()
              }
            }}
          >
            <div className="relative w-full h-full max-w-full md:max-h-[85vh]">
              {bufferedLightboxIndexes.map((imageIndex) => (
                <SingleImageViewer
                  key={images[imageIndex]?.image_url || imageIndex}
                  src={images[imageIndex]?.image_url || ''}
                  alt={`${propertyTitle} view ${imageIndex + 1}`}
                  quality={isMobileViewport ? LIGHTBOX_MOBILE_QUALITY : LIGHTBOX_DESKTOP_QUALITY}
                  sourceWidth={isMobileViewport ? LIGHTBOX_MOBILE_MAX_WIDTH : LIGHTBOX_DESKTOP_MAX_WIDTH}
                  isActive={imageIndex === currentIndex}
                  loading="eager"
                  fetchPriority={imageIndex === currentIndex ? 'high' : 'low'}
                  onStatusChange={imageIndex === currentIndex ? setActiveLightboxImageReady : undefined}
                />
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
