export const supportTopics = ['Arrival & access', 'Something in the home', 'Concierge request', 'Missing points', 'Payment question', 'Other question'] as const
type Topic = typeof supportTopics[number]
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function parseGuestRequest(input: unknown): { id: string; topic: Topic; message: string; offerId: string | null } | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const body = input as Record<string, unknown>
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  if (typeof body.id !== 'string' || !uuid.test(body.id) || typeof body.topic !== 'string'
    || !supportTopics.includes(body.topic as Topic) || message.length < 10 || message.length > 2000) return null
  const offerId = body.offerId ?? null
  if (offerId !== null && (typeof offerId !== 'string' || !uuid.test(offerId) || body.topic !== 'Concierge request')) return null
  return { id: body.id, topic: body.topic as Topic, message, offerId: offerId as string | null }
}
