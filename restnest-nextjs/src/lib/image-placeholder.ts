const toBase64 = (value: string) =>
  typeof window === 'undefined' ? Buffer.from(value).toString('base64') : window.btoa(value)

export function shimmerDataURL(width = 1200, height = 800) {
  const svg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g">
          <stop stop-color="#f5f1e8" offset="20%" />
          <stop stop-color="#efe7d7" offset="50%" />
          <stop stop-color="#f5f1e8" offset="70%" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="#f5f1e8" />
      <rect id="r" width="${width}" height="${height}" fill="url(#g)" />
      <animate xlink:href="#r" attributeName="x" from="-${width}" to="${width}" dur="1.4s" repeatCount="indefinite" />
    </svg>
  `

  return `data:image/svg+xml;base64,${toBase64(svg)}`
}

export function solidColorDataURL(color = '#f5f1e8') {
  const svg = `
    <svg width="8" height="8" viewBox="0 0 8 8" xmlns="http://www.w3.org/2000/svg">
      <rect width="8" height="8" fill="${color}" />
    </svg>
  `

  return `data:image/svg+xml;base64,${toBase64(svg)}`
}

export function getDynamicBlurDataURL(width = 1200, height = 800, variant: 'shimmer' | 'solid' = 'shimmer') {
  return variant === 'solid' ? solidColorDataURL() : shimmerDataURL(width, height)
}
