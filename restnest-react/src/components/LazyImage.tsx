import { useEffect, useRef, useState } from 'react';

interface LazyImageProps {
  src: string;
  alt: string;
  className?: string;
  width?: string | number;
  height?: string | number;
  objectFit?: 'cover' | 'contain' | 'fill' | 'none' | 'scale-down';
  priority?: boolean;
  placeholderColor?: string;
  quality?: number;
  sizes?: string;
}

export default function LazyImage({
  src,
  alt,
  className = '',
  width,
  height,
  objectFit = 'cover',
  priority = false,
  placeholderColor = '#f3f4f6',
  quality: _quality = 80,
  sizes = '100vw'
}: LazyImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // Generate tiny placeholder URL
  const placeholderSrc = src.includes('?')
    ? `${src}&w=20&q=10`
    : `${src}?w=20&q=10`;

  const loadingAttribute = priority ? 'eager' : 'lazy';
  const fetchPriorityAttribute = priority ? 'high' : 'auto';

  useEffect(() => {
    if (!imgRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && imgRef.current?.complete) {
            setIsLoaded(true);
          }
        });
      },
      {
        rootMargin: '100px',
        threshold: 0.01
      }
    );

    if (imgRef.current) {
      observer.observe(imgRef.current);
    }

    return () => {
      if (imgRef.current) {
        observer.unobserve(imgRef.current);
      }
    };
  }, []);

  return (
    <div className={`relative overflow-hidden ${className}`} style={{ backgroundColor: placeholderColor }}>
      {/* Low-resolution placeholder */}
      <img
        src={placeholderSrc}
        alt=""
        className={`w-full h-full object-${objectFit} transition-opacity duration-300 absolute inset-0 blur-sm scale-105 ${isLoaded ? 'opacity-0' : 'opacity-50'}`}
        width={width}
        height={height}
        aria-hidden="true"
        // @ts-expect-error - fetchpriority is valid HTML but not yet in React types
        fetchpriority="low"
        loading="eager"
        decoding="async"
      />

      {/* Main image */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className={`w-full h-full object-${objectFit} transition-opacity duration-500 relative hover:scale-105 transition-transform ${isLoaded ? 'opacity-100' : 'opacity-0'}`}
        width={width}
        height={height}
        loading={loadingAttribute as 'eager' | 'lazy'}
        // @ts-expect-error - fetchpriority is valid HTML but not yet in React types
        fetchpriority={fetchPriorityAttribute}
        decoding="async"
        sizes={sizes}
        onLoad={() => setIsLoaded(true)}
      />
    </div>
  );
}
