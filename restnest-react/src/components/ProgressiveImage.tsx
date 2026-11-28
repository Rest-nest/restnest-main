import { useState, useEffect, useRef } from 'react';

interface ProgressiveImageProps {
  src: string;
  alt: string;
  className?: string;
  placeholderColor?: string;
}

export default function ProgressiveImage({
  src,
  alt,
  className = '',
  placeholderColor: _placeholderColor = '#f3f4f6'
}: ProgressiveImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [isInView, setIsInView] = useState(false);
  const imgRef = useRef<HTMLDivElement>(null);

  // Intersection Observer for lazy loading
  useEffect(() => {
    if (!imgRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsInView(true);
            observer.disconnect();
          }
        });
      },
      {
        rootMargin: '50px',
        threshold: 0.01
      }
    );

    observer.observe(imgRef.current);

    return () => observer.disconnect();
  }, []);

  // Generate tiny blur placeholder (10px wide)
  const placeholderSrc = src.includes('?') ? `${src}&w=10&q=10&blur=50` : `${src}?w=10&q=10&blur=50`;

  return (
    <div ref={imgRef} className={`relative overflow-hidden bg-gray-200 ${className}`}>
      {/* Tiny blurred placeholder - always loads immediately */}
      <img
        src={placeholderSrc}
        alt=""
        className="absolute inset-0 w-full h-full object-cover blur-sm scale-110"
        aria-hidden="true"
        loading="eager"
        style={{
          opacity: isLoaded ? 0 : 1,
          transition: 'opacity 0.4s ease-out'
        }}
      />

      {/* Main image - loads when in viewport */}
      {isInView && (
        <img
          src={src}
          alt={alt}
          className="absolute inset-0 w-full h-full object-cover"
          loading="lazy"
          decoding="async"
          onLoad={() => setIsLoaded(true)}
          style={{
            opacity: isLoaded ? 1 : 0,
            transition: 'opacity 0.4s ease-in'
          }}
        />
      )}

      {/* Loading indicator */}
      {!isLoaded && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-gold/30 border-t-gold animate-spin"></div>
        </div>
      )}
    </div>
  );
}
