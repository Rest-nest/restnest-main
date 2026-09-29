import { useEffect } from 'react';
import { X } from 'lucide-react';
import { SmartImage } from '@/components/ui/SmartImage';

export interface LightboxPhoto {
  id?: string | number;
  image_url: string;
}

interface PropertyLightboxProps {
  images: LightboxPhoto[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

export function PropertyLightbox({ images, index, onIndexChange, onClose }: PropertyLightboxProps) {
  const count = images.length;

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onIndexChange((index + 1) % count);
      if (e.key === 'ArrowLeft') onIndexChange((index - 1 + count) % count);
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [index, count, onIndexChange, onClose]);

  if (count === 0) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center">
      {/* Close button */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 text-white hover:text-gray-300 transition-colors z-10"
        aria-label="Close lightbox"
      >
        <X className="h-8 w-8" />
      </button>

      {/* Navigation - Previous */}
      {count > 1 && (
        <button
          onClick={() => onIndexChange((index - 1 + count) % count)}
          className="absolute left-4 text-white hover:text-gray-300 transition-colors z-10 p-2"
          aria-label="Previous image"
        >
          <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
      )}

      {/* Main image */}
      <div className="relative max-w-5xl max-h-[90vh] w-full h-full flex items-center justify-center p-4">
        <SmartImage
          src={images[index].image_url}
          alt={`Photo ${index + 1} of ${count}`}
          className="max-w-full max-h-full object-contain"
          eager
        />
      </div>

      {/* Navigation - Next */}
      {count > 1 && (
        <button
          onClick={() => onIndexChange((index + 1) % count)}
          className="absolute right-4 text-white hover:text-gray-300 transition-colors z-10 p-2"
          aria-label="Next image"
        >
          <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      )}

      {/* Image counter */}
      {count > 1 && (
        <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-black/50 text-white px-4 py-2 rounded-full text-sm">
          {index + 1} / {count}
        </div>
      )}
    </div>
  );
}
