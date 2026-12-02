export interface GuideSection {
  id: string; title: string; instructions: string
  imageUrl?: string; imageAlt?: string; videoUrl?: string
  steps?: string[]; kind?: 'guide' | 'essential' | 'arrival' | 'departure'
}

export function parseGuideSections(value: unknown): GuideSection[] | null {
  if (!Array.isArray(value) || value.length > 20) return null
  const result: GuideSection[] = []
  const ids = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null
    const { id, title, instructions, imageUrl, imageAlt, videoUrl, steps, kind } = entry as Record<string, unknown>
    if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(id) || ids.has(id) ||
        typeof title !== 'string' || !title.trim() || title.length > 120 ||
        typeof instructions !== 'string' || instructions.length > 4000) return null
    for (const url of [imageUrl, videoUrl]) {
      if (url != null && url !== '') {
        if (typeof url !== 'string' || url.length > 2000) return null
        try { if (new URL(url).protocol !== 'https:') return null } catch { return null }
      }
    }
    if (imageAlt != null && (typeof imageAlt !== 'string' || imageAlt.length > 240)) return null
    if (kind != null && !['guide', 'essential', 'arrival', 'departure'].includes(kind as string)) return null
    if (steps != null && (!Array.isArray(steps) || steps.length > 20 || steps.some(step => typeof step !== 'string' || step.length > 500))) return null
    ids.add(id)
    result.push({ id, title: title.trim(), instructions: instructions.trim(),
      ...(imageUrl ? { imageUrl: (imageUrl as string).trim() } : {}),
      ...(imageAlt ? { imageAlt: (imageAlt as string).trim() } : {}),
      ...(videoUrl ? { videoUrl: (videoUrl as string).trim() } : {}),
      ...(steps ? { steps: (steps as string[]).map(step => step.trim()).filter(Boolean) } : {}),
      ...(kind ? { kind: kind as GuideSection['kind'] } : {}),
    })
  }
  return result
}
