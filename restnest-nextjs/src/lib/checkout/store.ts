import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { CheckoutError, RETENTION_MS, type Attempt } from './domain.ts'

type Data = { attempts: Record<string, Attempt>; limits: Record<string, { count: number; until: number }> }
const empty = (): Data => ({ attempts: {}, limits: {} })

/** Local mock storage only. Atomic replacement and exclusive locks serialize processes. */
export class MockCheckoutStore {
  private directory: string
  private clock: () => number
  constructor(directory = join(tmpdir(), 'restnest-checkout-mock-v1'), clock = Date.now) { this.directory = directory; this.clock = clock }

  async transaction<T>(operation: (data: Data) => T | Promise<T>): Promise<T> {
    await mkdir(this.directory, { recursive: true })
    const lock = join(this.directory, 'store.lock')
    let acquired = false
    for (let i = 0; i < 100; i++) {
      try { await mkdir(lock); acquired = true; break } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        await new Promise(resolve => setTimeout(resolve, 20))
      }
    }
    if (!acquired) throw new CheckoutError('Checkout storage is busy. Please try again.', 503)
    const path = join(this.directory, 'store.json')
    const temporary = join(this.directory, `${randomUUID()}.tmp`)
    try {
      let data = empty()
      try { data = JSON.parse(await readFile(path, 'utf8')) as Data } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      const now = this.clock()
      for (const [id, entry] of Object.entries(data.attempts)) if (entry.createdAt + RETENTION_MS + 3600000 < now) delete data.attempts[id]
      for (const [key, limit] of Object.entries(data.limits)) if (limit.until < now) delete data.limits[key]
      const result = await operation(data)
      await writeFile(temporary, JSON.stringify(data), { mode: 0o600 })
      await rename(temporary, path)
      return result
    } finally {
      await rm(temporary, { force: true }).catch(() => {})
      await rm(lock, { recursive: true, force: true })
    }
  }
}

export function limit(data: Data, key: string, maximum: number, now = Date.now()) {
  const entry = data.limits[key]
  if (entry && entry.until > now && entry.count >= maximum) throw new CheckoutError('Too many checkout requests. Try again later.', 429)
  data.limits[key] = entry && entry.until > now ? { ...entry, count: entry.count + 1 } : { count: 1, until: now + 3600000 }
}
