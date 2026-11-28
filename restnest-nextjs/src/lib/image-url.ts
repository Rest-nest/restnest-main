const SUPABASE_PUBLIC_OBJECT_SEGMENT = '/storage/v1/object/public/'
const SUPABASE_PUBLIC_RENDER_SEGMENT = '/storage/v1/render/image/public/'

type SupabaseImageTransformOptions = {
  width?: number
  height?: number
  quality?: number
}

const toRoundedPositiveInt = (value?: number) => {
  if (!value || !Number.isFinite(value) || value <= 0) return null
  return Math.round(value)
}

export function isSupabaseRenderedImageUrl(src: string) {
  if (!src) return false

  try {
    const url = new URL(src)
    return url.pathname.includes(SUPABASE_PUBLIC_RENDER_SEGMENT)
  } catch {
    return false
  }
}

export function getSupabaseTransformedImageUrl(
  src: string,
  { width, height, quality }: SupabaseImageTransformOptions = {}
) {
  if (!src) return src

  let url: URL

  try {
    url = new URL(src)
  } catch {
    return src
  }

  const isPublicObjectUrl = url.pathname.includes(SUPABASE_PUBLIC_OBJECT_SEGMENT)
  const isRenderedUrl = url.pathname.includes(SUPABASE_PUBLIC_RENDER_SEGMENT)

  if (!isPublicObjectUrl && !isRenderedUrl) {
    return src
  }

  if (isPublicObjectUrl) {
    url.pathname = url.pathname.replace(
      SUPABASE_PUBLIC_OBJECT_SEGMENT,
      SUPABASE_PUBLIC_RENDER_SEGMENT
    )
  }

  const resolvedWidth = toRoundedPositiveInt(width)
  const resolvedHeight = toRoundedPositiveInt(height)
  const resolvedQuality = 100

  if (resolvedWidth) {
    url.searchParams.set('width', String(resolvedWidth))
  }

  if (resolvedHeight) {
    url.searchParams.set('height', String(resolvedHeight))
  }

  if (resolvedQuality) {
    url.searchParams.set('quality', String(resolvedQuality))
  }

  return url.toString()
}
