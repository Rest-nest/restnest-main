export interface GuideSection { id: string; title: string; instructions: string }

export function parseGuideSections(value: unknown): GuideSection[] | null {
  if (!Array.isArray(value) || value.length > 20) return null
  const result: GuideSection[] = []
  const ids = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null
    const { id, title, instructions } = entry as Record<string, unknown>
    if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(id) || ids.has(id) ||
        typeof title !== 'string' || !title.trim() || title.length > 120 ||
        typeof instructions !== 'string' || instructions.length > 4000) return null
    ids.add(id)
    result.push({ id, title: title.trim(), instructions: instructions.trim() })
  }
  return result
}
