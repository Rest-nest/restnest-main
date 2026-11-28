/**
 * Optimizes image URLs for better performance
 * Adds compression and sizing parameters for Unsplash and other image services
 */

export interface ImageOptions {
  width?: number;
  height?: number;
  quality?: number;
  format?: 'webp' | 'avif' | 'jpg' | 'png';
  fit?: 'cover' | 'contain' | 'fill';
}

export function optimizeImageUrl(url: string, width: number = 800, quality: number = 75): string {
  if (!url) return url;

  try {
    const urlObj = new URL(url);

    // For Unsplash images
    if (urlObj.hostname.includes('unsplash.com') || urlObj.hostname.includes('images.unsplash.com')) {
      urlObj.searchParams.set('w', width.toString());
      urlObj.searchParams.set('q', quality.toString());
      urlObj.searchParams.set('fm', 'webp'); // Use WebP format
      urlObj.searchParams.set('fit', 'crop');
      return urlObj.toString();
    }

    // For Supabase storage URLs
    if (urlObj.hostname.includes('supabase')) {
      // Supabase doesn't support dynamic resizing by default
      // But we can add query params if you have image transformation enabled
      return url;
    }

    // For other URLs, try to add basic compression params
    if (!urlObj.search) {
      return `${url}?w=${width}&q=${quality}`;
    }

    return url;
  } catch (error) {
    // If URL parsing fails, return original
    return url;
  }
}

/**
 * Get optimized thumbnail URL (smaller, lower quality)
 */
export function getThumbnailUrl(url: string): string {
  return optimizeImageUrl(url, 400, 60);
}

/**
 * Get optimized card image URL (medium size, good quality)
 */
export function getCardImageUrl(url: string): string {
  return optimizeImageUrl(url, 800, 75);
}

/**
 * Get optimized hero image URL (large, high quality)
 */
export function getHeroImageUrl(url: string): string {
  return optimizeImageUrl(url, 1920, 85);
}

/**
 * Get optimized gallery image URL (full size, high quality)
 */
export function getGalleryImageUrl(url: string): string {
  return optimizeImageUrl(url, 1600, 90);
}

/**
 * Generate responsive srcset for images
 */
export function generateSrcSet(
  src: string,
  options: ImageOptions & { widths?: number[] } = {}
): string {
  const { widths = [320, 640, 768, 1024, 1200, 1920], quality = 75, format = 'webp', fit = 'cover' } = options;

  return widths
    .map(w => {
      const optimizedUrl = optimizeImageUrlWithFormat(src, w, quality, format, fit);
      return `${optimizedUrl} ${w}w`;
    })
    .join(', ');
}

/**
 * Optimize image URL with specific format
 */
function optimizeImageUrlWithFormat(
  src: string,
  width: number,
  quality: number,
  format: string,
  fit: string
): string {
  if (!src) return src;

  try {
    const urlObj = new URL(src);

    // For Unsplash images
    if (urlObj.hostname.includes('unsplash.com') || urlObj.hostname.includes('images.unsplash.com')) {
      urlObj.searchParams.set('w', width.toString());
      urlObj.searchParams.set('q', quality.toString());
      urlObj.searchParams.set('fm', format);
      urlObj.searchParams.set('fit', fit);
      return urlObj.toString();
    }

    // For other URLs
    return src;
  } catch {
    return src;
  }
}

/**
 * Get image dimensions from URL
 */
export function getImageDimensions(src: string): { width: number; height: number } | null {
  try {
    const url = new URL(src, window.location.origin);
    const width = url.searchParams.get('w') || url.searchParams.get('width');
    const height = url.searchParams.get('h') || url.searchParams.get('height');

    if (width && height) {
      return {
        width: parseInt(width),
        height: parseInt(height)
      };
    }
  } catch {
    // Ignore URL parsing errors
  }

  return null;
}

/**
 * Calculate aspect ratio from dimensions
 */
export function getAspectRatio(width: number, height: number): number {
  return width / height;
}

/**
 * Generate placeholder color based on image hash
 */
export function getPlaceholderColor(src: string): string {
  // Generate a consistent color based on the image URL
  let hash = 0;
  for (let i = 0; i < src.length; i++) {
    hash = src.charCodeAt(i) + ((hash << 5) - hash);
  }

  const h = Math.abs(hash % 360);
  return `hsl(${h}, 20%, 80%)`;
}

/**
 * Check if browser supports WebP
 */
export async function supportsWebP(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  // Check cached result
  const cached = sessionStorage.getItem('supportsWebP');
  if (cached !== null) {
    return cached === 'true';
  }

  return new Promise((resolve) => {
    const webP = new Image();
    webP.onload = () => {
      const supported = webP.width > 0 && webP.height > 0;
      sessionStorage.setItem('supportsWebP', supported.toString());
      resolve(supported);
    };
    webP.onerror = () => {
      sessionStorage.setItem('supportsWebP', 'false');
      resolve(false);
    };
    webP.src = 'data:image/webp;base64,UklGRjoAAABXRUJQVlA4IC4AAACyAgCdASoCAAIALmk0mk0iIiIiIgBoSygABc6WWgAA/veff/0PP8bA//LwYAAA';
  });
}

/**
 * Get best supported image format for browser
 */
export async function getBestFormat(): Promise<'webp' | 'avif' | 'jpg'> {
  if (typeof window === 'undefined') return 'jpg';

  // Check AVIF support
  const avifSupported = document.createElement('canvas').toDataURL('image/avif').indexOf('data:image/avif') === 0;
  if (avifSupported) return 'avif';

  // Check WebP support
  const webPSupported = await supportsWebP();
  if (webPSupported) return 'webp';

  return 'jpg';
}

/**
 * Preload critical images
 */
export function preloadImage(src: string, options: ImageOptions = {}): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const optimizedSrc = optimizeImageUrl(src, options.width || 800, options.quality || 75);

    img.onload = () => resolve(img);
    img.onerror = reject;

    img.src = optimizedSrc;
  });
}

/**
 * Batch preload multiple images
 */
export async function preloadImages(
  images: Array<{ src: string; options?: ImageOptions }>
): Promise<void> {
  const promises = images.map(({ src, options }) => preloadImage(src, options));
  await Promise.all(promises);
}
