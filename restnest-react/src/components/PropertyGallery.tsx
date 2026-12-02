import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import ResponsiveImage from './ResponsiveImage';

interface PropertyGalleryProps {
  images: string[];
  propertyName: string;
}

export default function PropertyGallery({ images: originalImages, propertyName }: PropertyGalleryProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const mainSwiperRef = useRef<any>(null);
  const thumbnailContainerRef = useRef<HTMLDivElement>(null);

  // Prevent body scroll when lightbox is open
  useEffect(() => {
    if (lightboxOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [lightboxOpen]);

  // Auto-scroll thumbnail strip when current index changes
  useEffect(() => {
    if (!thumbnailContainerRef.current) return;

    const container = thumbnailContainerRef.current;
    const thumbnailButtons = container.querySelectorAll('button');
    const currentThumbnail = thumbnailButtons[currentIndex];

    if (currentThumbnail) {
      currentThumbnail.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center'
      });
    }
  }, [currentIndex]);

  // Normalize and ensure unique images
  const normalizedImages = originalImages.map(img => img.split('?')[0]);
  const uniqueImages = [...new Set(normalizedImages)].filter(Boolean);

  // Use a default image if no images are available
  const images = uniqueImages.length > 0
    ? uniqueImages
    : ['https://images.unsplash.com/photo-1600585154340-be6161a56a0c?ixlib=rb-4.0.3'];

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!lightboxOpen) return;

      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowLeft') {
        mainSwiperRef.current?.slidePrev();
      } else if (e.key === 'ArrowRight') {
        mainSwiperRef.current?.slideNext();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen]);

  const openLightbox = (index: number) => {
    setCurrentIndex(index);
    setLightboxOpen(true);
  };

  const handleThumbnailClick = (index: number) => {
    setCurrentIndex(index);
    mainSwiperRef.current?.slideTo(index);
  };

  return (
    <>
      {/* Property Gallery Grid */}
      <div className="property-gallery">
        {/* Mobile Layout: Compact 2 row design */}
        <div className="grid md:hidden grid-cols-2 gap-2">
          {/* Main large image - full width */}
          <div className="col-span-2">
            <div
              className="relative h-[240px] overflow-hidden cursor-pointer group"
              onClick={() => openLightbox(0)}
            >
              <ResponsiveImage
                src={images[0]}
                alt={`${propertyName} main view`}
                className="w-full h-full group-hover:scale-105 transition-transform duration-500"
                priority={true}
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-300"></div>
              <div className="absolute bottom-2 right-2 bg-black/60 text-white px-2 py-1 text-xs rounded-full">
                {images.length}
              </div>
            </div>
          </div>

          {/* Second image */}
          {images[1] && (
            <div
              className="overflow-hidden relative cursor-pointer group"
              onClick={() => openLightbox(1)}
            >
              <ResponsiveImage
                src={images[1]}
                alt={`${propertyName} view 2`}
                className="w-full h-[120px] group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-300"></div>
            </div>
          )}

          {/* View all photos button */}
          {images.length > 1 && (
            <div className="relative cursor-pointer overflow-hidden">
              <button
                onClick={() => openLightbox(0)}
                className="relative text-white flex items-center justify-center h-[120px] w-full overflow-hidden group"
              >
                {/* Blurred background image */}
                {images[2] && (
                  <ResponsiveImage
                    src={images[2]}
                    alt="Gallery preview"
                    className="absolute inset-0 w-full h-full blur-sm scale-110 group-hover:scale-125 transition-transform duration-700"
                  />
                )}
                {/* Dark overlay */}
                <div className="absolute inset-0 bg-black/70 group-hover:bg-black/50 transition-all duration-500"></div>
                {/* Gold accent gradient */}
                <div className="absolute inset-0 bg-gradient-to-br from-gold/20 to-transparent opacity-60 group-hover:opacity-80 transition-opacity duration-500"></div>

                {/* Text content */}
                <div className="relative z-10 text-center px-4">
                  <div className="text-4xl font-light mb-1.5 drop-shadow-lg group-hover:scale-105 transition-transform duration-300">
                    +{images.length - 2}
                  </div>
                  <div className="h-px w-10 bg-white/80 mx-auto mb-1.5"></div>
                  <span className="font-light text-[10px] uppercase tracking-[0.2em] drop-shadow-lg">View All</span>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Desktop Layout: 3x2 grid */}
        <div className="hidden md:grid grid-cols-3 gap-3">
          {/* Main large image */}
          <div className="col-span-2 row-span-2">
            <div
              className="relative h-[350px] lg:h-[550px] overflow-hidden cursor-pointer group"
              onClick={() => openImageView(0)}
            >
              <ResponsiveImage
                src={images[0]}
                alt={`${propertyName} main view`}
                className="w-full h-full group-hover:scale-105 transition-transform duration-500"
                priority={true}
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-300"></div>
              <div className="absolute bottom-3 right-3 bg-black/60 text-white px-3 py-1.5 text-sm rounded-full">
                1 / {images.length}
              </div>
            </div>
          </div>

          {/* 4 smaller images */}
          {images.slice(1, 5).map((image, index) => (
            <div
              key={index}
              className="overflow-hidden relative cursor-pointer group"
              onClick={() => openLightbox(index + 1)}
            >
              <ResponsiveImage
                src={image}
                alt={`${propertyName} view ${index + 1}`}
                className="w-full h-[175px] lg:h-[205px] group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-300"></div>
              <div className="absolute top-2 right-2 bg-black/60 text-white px-2 py-1 text-xs rounded-full">
                {index + 2}
              </div>
            </div>
          ))}

          {/* View all photos button */}
          {images.length > 1 && (
            <div className="relative cursor-pointer overflow-hidden">
              <button
                onClick={() => openLightbox(0)}
                className="relative text-white flex items-center justify-center h-[175px] lg:h-[205px] w-full overflow-hidden group"
              >
                {/* Blurred background image */}
                {images[5] && (
                  <ResponsiveImage
                    src={images[5]}
                    alt="Gallery preview"
                    className="absolute inset-0 w-full h-full blur-sm scale-110 group-hover:scale-125 transition-transform duration-700"
                  />
                )}
                {/* Dark overlay */}
                <div className="absolute inset-0 bg-black/70 group-hover:bg-black/50 transition-all duration-500"></div>
                {/* Gold accent gradient */}
                <div className="absolute inset-0 bg-gradient-to-br from-gold/20 to-transparent opacity-60 group-hover:opacity-80 transition-opacity duration-500"></div>

                {/* Text content */}
                <div className="relative z-10 text-center px-4">
                  <div className="text-5xl md:text-6xl font-light mb-2 drop-shadow-lg group-hover:scale-105 transition-transform duration-300">
                    +{images.length - 5}
                  </div>
                  <div className="h-px w-12 bg-white/80 mx-auto mb-2"></div>
                  <span className="font-light text-xs uppercase tracking-[0.2em] drop-shadow-lg">View Gallery</span>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modern Swiper Lightbox */}
      {lightboxOpen && createPortal(
        <div className="fixed inset-0 bg-black z-50 flex flex-col animate-fadeIn">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-black/80 backdrop-blur-sm border-b border-white/10">
            <div>
              <h3 className="text-lg font-light text-white">{propertyName}</h3>
              <p className="text-sm text-white/60">{currentIndex + 1} / {images.length}</p>
            </div>
            <button
              onClick={() => setLightboxOpen(false)}
              className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-lg transition-all duration-300"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
                className="w-5 h-5"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span className="text-sm font-medium">Close</span>
            </button>
          </div>

          <div className="h-[calc(100vh-80px)] w-full overflow-y-auto bg-gray-50">
            <div className="container mx-auto px-4 md:px-8 py-8">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                {images.map((image, index) => (
                  <div
                    key={index}
                    className="aspect-[3/2] cursor-pointer overflow-hidden group relative shadow-md hover:shadow-xl transition-all duration-300"
                    onClick={() => openImageView(index)}
                  >
                    <ResponsiveImage
                      src={image}
                      alt={`${propertyName} view ${index + 1}`}
                      className="w-full h-full group-hover:scale-110 transition-transform duration-500"
                      fillParent={true}
                    />
                  </div>
                </SwiperSlide>
              ))}
            </Swiper>

            {/* Navigation buttons overlay */}
            <button
              onClick={() => mainSwiperRef.current?.slidePrev()}
              className="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 md:w-16 md:h-16 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm text-white transition-all duration-300 z-10"
              aria-label="Previous image"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2.5"
                stroke="currentColor"
                className="w-6 h-6 md:w-8 md:h-8"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
            </button>

            <button
              onClick={() => mainSwiperRef.current?.slideNext()}
              className="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 md:w-16 md:h-16 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm text-white transition-all duration-300 z-10"
              aria-label="Next image"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2.5"
                stroke="currentColor"
                className="w-6 h-6 md:w-8 md:h-8"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </button>
          </div>

          {/* Thumbnail Strip */}
          <div
            ref={thumbnailContainerRef}
            className="h-24 bg-black/80 backdrop-blur-sm border-t border-white/10 overflow-x-auto scroll-smooth"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' } as React.CSSProperties}
          >
            <div className="flex gap-2 px-4 py-3 h-full items-center">
              {images.map((image, index) => (
                <button
                  key={index}
                  onClick={() => handleThumbnailClick(index)}
                  className={`flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-all duration-200 ${
                    index === currentIndex
                      ? 'border-gold opacity-100 scale-105'
                      : 'border-transparent opacity-50 hover:opacity-100'
                  }`}
                >
                  <img
                    src={getCardImageUrl(image)}
                    alt={`Thumbnail ${index + 1}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
