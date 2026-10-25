import { hash, selection, mockQuote, owned, prepare, confirm, reconcile, authenticate, publicAttempt, CheckoutError, type MockProperty, type Outcome } from './domain.ts'
import { MockCheckoutStore, limit } from './store.ts'

export class CheckoutService {
  private store: MockCheckoutStore
  private property: (id: string) => Promise<MockProperty>
  private clock: () => number
  constructor(store: MockCheckoutStore, property: (id: string) => Promise<MockProperty>, clock = Date.now) { this.store = store; this.property = property; this.clock = clock }

  private async consume(owner: string, action: 'quote' | 'updates', maximum: number) {
    // Commit accounting separately so a later validation error cannot roll it back.
    await this.store.transaction(data => { limit(data, `${owner}:${action}`, maximum, this.clock()) })
  }

  async quote(owner: string, body: Record<string, unknown>) {
    await this.consume(owner, 'quote', 30)
    const input = selection(body, this.clock())
    const key = String(body.operationKey ?? '')
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(key)) throw new CheckoutError('Invalid operation key.')
    const property = await this.property(input.propertyId)
    const quote = mockQuote(input, property)
    const fingerprint = hash(JSON.stringify(input))
    const id = hash(`${owner}:quote:${key}`)
    return this.store.transaction(data => {
      if (data.attempts[id]) {
        const previous = owned(data.attempts[id], owner, this.clock())
        if (previous.fingerprint !== fingerprint) throw new CheckoutError('Use a new operation key for a different selection.', 409)
        return publicAttempt(previous)
      }
      const now = this.clock()
      const attempt = { id, owner, fingerprint, quote, createdAt: now, expiresAt: now + 15 * 60000, state: 'quoted' as const }
      data.attempts[id] = attempt
      return publicAttempt(attempt)
    })
  }

  async update(owner: string, id: string, action: 'setup' | 'confirm' | 'status', body: Record<string, unknown> = {}) {
    await this.consume(owner, 'updates', 180)
    if (!/^[a-f0-9]{64}$/.test(id)) throw new CheckoutError('Checkout not found.', 404)
    return this.store.transaction(data => {
      const attempt = owned(data.attempts[id], owner, this.clock())
      if (action === 'setup') prepare(attempt, this.clock())
      if (action === 'confirm') {
        if (typeof body.operationKey === 'string' && Object.values(data.attempts).some(other => other.id !== id && other.owner === owner && other.operationKey === body.operationKey)) throw new CheckoutError('This operation key belongs to a different checkout.', 409)
        if (body.authentication === 'complete' || body.authentication === 'cancel') authenticate(attempt, body.authentication)
        else confirm(attempt, String(body.operationKey ?? ''), body.outcome as Outcome, Number(body.acceptedCents), this.clock())
      }
      if (action === 'status') reconcile(attempt)
      return publicAttempt(attempt)
    })
  }
}
