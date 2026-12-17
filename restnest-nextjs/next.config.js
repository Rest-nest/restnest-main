const { MEDIA_HOSTS } = require('./src/lib/media-hosts')

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // /journey and /collective-rentals were retired 2026-12-17: the route folders are deleted,
  // so without these the two URLs would answer 404 and any backlink, saved link or indexed
  // entry would dead-end. 301 (permanent) hands their authority to the nearest live page.
  // Relative destinations only, so staging and production each redirect within their own
  // origin — see src/lib/site-url.js for why absolute URLs are never written into routes.
  async redirects() {
    return [
      { source: '/journey', destination: '/about', permanent: true },
      { source: '/collective-rentals', destination: '/contact', permanent: true },
    ]
  },
  experimental: {
    // Keep static generation from saturating the shared staging server.
    cpus: 4,
  },
  turbopack: {
    root: __dirname,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'www.visitwestside.com',
        pathname: '/wp-content/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'restnest.ca',
      },
      {
        protocol: 'https',
        hostname: 'placehold.co',
      },
      // Every media origin lives in one list (src/lib/media-hosts.js) so this file,
      // GuestImage.tsx and the layout preconnects cannot drift apart.
      ...MEDIA_HOSTS.map((hostname) => ({ protocol: 'https', hostname })),
    ],
    // Allow the broader quality range used by direct and server-optimized image tiers.
    qualities: [24, 32, 40, 48, 52, 56, 60, 64, 68, 70, 72, 75, 78],
    formats: ['image/webp'], // webp only — avif encoding is CPU-heavy on server
    // Include sharper retina-friendly widths for gallery and card images.
    deviceSizes: [360, 640, 720, 828, 900, 960, 1080, 1280, 1600, 1920],
    imageSizes: [32, 64, 128, 256, 384, 512],
    minimumCacheTTL: 31536000, // 1 year – images are immutable (timestamped filenames)
    dangerouslyAllowSVG: false,
  },
  // Enable React strict mode
  reactStrictMode: true,
  // Optimize CSS
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
}

module.exports = nextConfig
