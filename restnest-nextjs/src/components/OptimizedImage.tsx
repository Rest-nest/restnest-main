'use client'

import NextImage, { type ImageProps } from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { isSupabaseRenderedImageUrl } from '@/lib/image-url'

type OptimizedImageProps = ImageProps & {
  fadeInDurationMs?: number
  showLoader?: boolean
  loaderClassName?: string
}

const SHIMMER_BLUR_DATA_URL =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCA2NCA0OCIgcG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImciIHgxPSIwJSIgeTE9IjAlIiB4Mj0iMTAwJSIgeTI9IjAlIj48c3RvcCBzdG9wLWNvbG9yPSIjZTdlN2U3IiBvZmZzZXQ9IjAlIi8+PHN0b3Agc3RvcC1jb2xvcj0iI2YzZjNmMyIgb2Zmc2V0PSI1MCUiLz48c3RvcCBzdG9wLWNvbG9yPSIjZTdlN2U3IiBvZmZzZXQ9IjEwMCUiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cmVjdCB3aWR0aD0iNjQiIGhlaWdodD0iNDgiIGZpbGw9InVybCgjZykiLz48L3N2Zz4='
const loadedImageSources = new Set<string>()

function isSvgSource(src: ImageProps['src']) {
  return typeof src === 'string' && src.toLowerCase().endsWith('.svg')
}

function getSourceKey(src: ImageProps['src']) {
  if (typeof src === 'string') return src
  if ('src' in src && typeof src.src === 'string') return src.src
  return ''
}

function isBypassedRemoteImageSource(src: ImageProps['src']) {
  return typeof src === 'string' && isSupabaseRenderedImageUrl(src)
}

function getWrapperStyle(props: Pick<ImageProps, 'fill' | 'width' | 'height'>) {
  if (props.fill) return undefined
  if (typeof props.width === 'number' && typeof props.height === 'number') {
    return { width: `${props.width}px`, height: `${props.height}px` }
  }

  return undefined
}

function PlainOptimizedImage({
  alt,
  className,
  placeholder,
  blurDataURL,
  fadeInDurationMs = 0,
  priority,
  loading,
  style,
  ...props
}: OptimizedImageProps) {
  const isSvg = isSvgSource(props.src)
  const shouldBypassOptimization = isSvg || isBypassedRemoteImageSource(props.src)
  const shouldUseBlur = !isSvg && placeholder !== 'empty'
  const resolvedBlurDataURL = shouldUseBlur ? (blurDataURL || SHIMMER_BLUR_DATA_URL) : undefined
  const wrapperStyle = getWrapperStyle(props)
  const transitionDuration = fadeInDurationMs > 0 ? `${fadeInDurationMs}ms` : undefined

  if (isSvg && typeof props.src === 'string') {
    const imgEl = (
      <img
        src={props.src}
        alt={alt}
        className={className}
        loading={priority ? 'eager' : (loading ?? 'lazy')}
        decoding={priority ? 'sync' : 'async'}
        onLoad={props.onLoad}
        onError={props.onError}
        style={{
          ...(style || {}),
          transitionDuration,
        }}
        width={typeof props.width === 'number' ? props.width : undefined}
        height={typeof props.height === 'number' ? props.height : undefined}
      />
    )

    if (props.fill) return imgEl

    return (
      <div className="relative inline-block overflow-hidden align-middle" style={wrapperStyle}>
        {imgEl}
      </div>
    )
  }

  const imageEl = (
    <NextImage
      alt={alt}
      className={className}
      placeholder={shouldUseBlur ? 'blur' : 'empty'}
      blurDataURL={resolvedBlurDataURL}
      unoptimized={shouldBypassOptimization}
      priority={priority}
      loading={priority ? undefined : (loading ?? 'lazy')}
      decoding="async"
      onLoad={props.onLoad}
      onError={props.onError}
      style={{
        ...(style || {}),
        transitionDuration,
      }}
      {...props}
    />
  )

  if (props.fill) {
    return imageEl
  }

  return (
    <div className="relative inline-block overflow-hidden align-middle" style={wrapperStyle}>
      {imageEl}
    </div>
  )
}

function StatefulOptimizedImage({
  alt,
  className,
  placeholder,
  blurDataURL,
  fadeInDurationMs,
  showLoader = false,
  loaderClassName,
  onLoad,
  priority,
  loading,
  style,
  ...props
}: OptimizedImageProps & { fadeInDurationMs: number }) {
  const imageRef = useRef<HTMLImageElement | null>(null)
  const srcKey = getSourceKey(props.src)
  const [isLoaded, setIsLoaded] = useState(() => loadedImageSources.has(srcKey))
  const isSvg = isSvgSource(props.src)
  const shouldBypassOptimization = isSvg || isBypassedRemoteImageSource(props.src)
  const shouldUseBlur = !isSvg && placeholder !== 'empty'
  const resolvedBlurDataURL = shouldUseBlur ? (blurDataURL || SHIMMER_BLUR_DATA_URL) : undefined
  const wrapperStyle = getWrapperStyle(props)
  const transitionClasses = isLoaded ? 'opacity-100' : 'opacity-0'

  useEffect(() => {
    setIsLoaded(loadedImageSources.has(srcKey))
  }, [srcKey])

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      const img = imageRef.current
      if (!img) return

      if (img.complete && img.naturalWidth > 0) {
        if (srcKey) {
          loadedImageSources.add(srcKey)
        }
        setIsLoaded(true)
      }
    })

    return () => window.cancelAnimationFrame(frameId)
  }, [srcKey])

  const handleLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    if (srcKey) {
      loadedImageSources.add(srcKey)
    }
    setIsLoaded(true)
    onLoad?.(event as never)
  }

  if (isSvg && typeof props.src === 'string') {
    const svgTransitionClasses = priority ? 'opacity-100' : transitionClasses
    const imgEl = (
      <img
        ref={imageRef}
        src={props.src}
        alt={alt}
        className={`${className ?? ''} transition-opacity ease-in-out ${svgTransitionClasses}`.trim()}
        loading={priority ? 'eager' : (loading ?? 'lazy')}
        decoding={priority ? 'sync' : 'async'}
        onLoad={handleLoad}
        onError={props.onError}
        style={{
          ...(style || {}),
          transitionDuration: priority ? '0ms' : `${fadeInDurationMs}ms`,
        }}
        width={typeof props.width === 'number' ? props.width : undefined}
        height={typeof props.height === 'number' ? props.height : undefined}
      />
    )

    if (props.fill) return imgEl

    return (
      <div className="relative inline-block overflow-hidden align-middle" style={wrapperStyle}>
        {imgEl}
      </div>
    )
  }

  const imageEl = (
    <>
      {!props.fill && showLoader && !isLoaded && (
        <div
          className={`absolute inset-0 z-10 flex items-center justify-center bg-gray-100 ${loaderClassName ?? ''}`.trim()}
          aria-hidden="true"
        >
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-dark/15 border-t-gold" />
        </div>
      )}
      <NextImage
        ref={imageRef}
        alt={alt}
        className={`${className ?? ''} transition-opacity ease-in-out ${transitionClasses}`.trim()}
        placeholder={shouldUseBlur ? 'blur' : 'empty'}
        blurDataURL={resolvedBlurDataURL}
        unoptimized={shouldBypassOptimization}
        priority={priority}
        loading={priority ? undefined : (loading ?? 'lazy')}
        decoding="async"
        onLoad={handleLoad}
        onError={props.onError}
        style={{
          ...(style || {}),
          transitionDuration: `${fadeInDurationMs}ms`,
        }}
        {...props}
      />
    </>
  )

  if (props.fill) {
    return imageEl
  }

  return (
    <div className="relative inline-block overflow-hidden align-middle" style={wrapperStyle}>
      {imageEl}
    </div>
  )
}

export default function OptimizedImage(props: OptimizedImageProps) {
  const fadeInDurationMs = props.fadeInDurationMs ?? 0
  const needsStatefulBehavior = fadeInDurationMs > 0 || props.showLoader === true

  if (needsStatefulBehavior) {
    return <StatefulOptimizedImage {...props} fadeInDurationMs={fadeInDurationMs} />
  }

  return <PlainOptimizedImage {...props} fadeInDurationMs={fadeInDurationMs} />
}
