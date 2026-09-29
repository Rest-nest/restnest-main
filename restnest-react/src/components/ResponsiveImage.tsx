import { useState, useRef, useEffect } from 'react';
import { getCardImageUrl, generateSrcSet } from '../lib/imageUtils';

interface ResponsiveImageProps {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  priority?: boolean;
  sizes?: string;
  quality?: number;
  objectFit?: 'cover' | 'contain' | 'fill';
  fillParent?: boolean; // New prop to make container absolute
}

/**
 * Add Supabase Storage image transformation parameters
 * Supabase supports these transformation parameters:
 * - width: resize image width
 * - height: resize image height
 * - quality: JPEG quality (1-100)
 * - resize: cover, contain, fill
 * - format: convert to webp, avif, etc.
 */
function addSupabaseTransformParams(url: string, size: number, quality: number = 75): string {
  try {
    const urlObj = new URL(url);
    urlObj.searchParams.set('width', size.toString());
    urlObj.searchParams.set('quality', quality.toString());
    urlObj.searchParams.set('resize', 'cover');
    urlObj.searchParams.set('format', 'webp');
    return urlObj.toString();
  } catch {
    return url;
  }
}

/**
 * Check if URL is a Supabase Storage URL
 */
function isSupabaseUrl(url: string): boolean {
  return url.includes('supabase.co/storage') || url.includes('supabase.co/storage/v1');
}

/**
 * Generate optimized src for Supabase images
 */
function getOptimizedSrc(url: string, size: number = 800, quality: number = 75): string {
  if (isSupabaseUrl(url)) {
    return addSupabaseTransformParams(url, size, quality);
  }
  return getCardImageUrl(url);
}

/**
 * Generate optimized srcset specifically for Supabase Storage URLs
 */
function generateSupabaseSrcSet(url: string, quality: number = 75): string {
  const sizes = [320, 480, 640, 800, 960, 1280];
  return sizes
    .map(size => {
      const optimizedUrl = addSupabaseTransformParams(url, size, quality);
      return `${optimizedUrl} ${size}w`;
    })
    .join(', ');
}

/**
 * Responsive Image Component with:
 * - Picture element for WebP/AVIF fallback
 * - Lazy loading with Intersection Observer
 * - Blur-up placeholder effect
 * - Responsive srcset
 * - Supabase Storage optimization
 */
export function ResponsiveImage({
  src,
  alt,
  className = '',
  width,
  height,
  priority = false,
  sizes = '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw',
  quality = 75,
  objectFit = 'cover',
  fillParent = false
}: ResponsiveImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isInView, setIsInView] = useState(priority);
  const imgRef = useRef<HTMLImageElement>(null);

  // Use Supabase-optimized srcset if applicable, otherwise fallback to imageUtils
  const isSupabaseImage = isSupabaseUrl(src);
  const srcSet = isSupabaseImage ? generateSupabaseSrcSet(src, quality) : generateSrcSet(src, { quality });
  const optimizedSrc = isSupabaseImage ? getOptimizedSrc(src, 800, quality) : getCardImageUrl(src);

  // Intersection Observer for lazy loading
  useEffect(() => {
    if (priority || !imgRef.current) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsInView(true);
          observer.disconnect();
        }
      },
      {
        rootMargin: '50px', // Start loading 50px before entering viewport
      }
    );

    observer.observe(imgRef.current);

    return () => observer.disconnect();
  }, [priority]);

  const handleLoad = () => {
    setIsLoaded(true);
  };

  const imgStyle = {
    width: width ? `${width}px` : '100%',
    height: height ? `${height}px` : 'auto',
    objectFit: objectFit,
    display: 'block' as const,
  };

  const containerStyle = {
    width: width ? `${width}px` : '100%',
    height: height ? `${height}px` : '100%',
  };

  return (
    <div className={`relative overflow-hidden bg-transparent leading-[0] ${fillParent ? 'absolute inset-0' : ''}`} style={containerStyle}>

      {/* Picture element with WebP support */}
      <picture>
        {/* WebP source */}
        <source
          srcSet={isInView ? generateSrcSet(src, { quality, format: 'webp' }) : undefined}
          sizes={sizes}
          type="image/webp"
        />

        {/* Fallback to JPEG */}
        <img
          ref={imgRef}
          src={isInView ? optimizedSrc : undefined}
          srcSet={isInView ? srcSet : undefined}
          sizes={sizes}
          alt={alt}
          width={width}
          height={height}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          onLoad={handleLoad}
          className={`transition-opacity duration-300 ${className} ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          }`}
          style={imgStyle}
        />
      </picture>
    </div>
  );
}

export default ResponsiveImage;
