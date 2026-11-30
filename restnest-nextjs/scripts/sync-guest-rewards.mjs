import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Runs in the application environment. Never pass the secret on the command line.
export async function syncAllRewards({ origin, secret, fetcher = fetch }) {
  if (!secret || secret.length < 32) throw new Error('Rewards sync secret is not configured')
  const base = new URL(origin)
  if (!['http:', 'https:'].includes(base.protocol)) throw new Error('Invalid application origin')
  let cursor = null
  let synced = 0
  let failed = 0
  const seen = new Set()
  do {
    const url = new URL('/api/guest/rewards/sync', base)
    if (cursor) url.searchParams.set('cursor', cursor)
    const response = await fetcher(url, {
      method: 'POST', headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(10 * 60 * 1000), redirect: 'error',
    })
    if (!response.ok) throw new Error(`Rewards sync returned HTTP ${response.status}`)
    const result = await response.json()
    if (!Number.isInteger(result.synced) || result.synced < 0 || !Number.isInteger(result.failed) || result.failed < 0
      || !(result.nextCursor === null || typeof result.nextCursor === 'string')) {
      throw new Error('Invalid rewards sync response')
    }
    synced += result.synced
    failed += result.failed
    cursor = result.nextCursor
    if (cursor && seen.has(cursor)) throw new Error('Rewards sync cursor did not advance')
    if (cursor) seen.add(cursor)
  } while (cursor)
  return { synced, failed }
}

// Importable for tests, executable in Coolify or a Plesk scheduled task.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const result = await syncAllRewards({
      origin: process.env.GUEST_REWARDS_SYNC_ORIGIN || `http://127.0.0.1:${process.env.PORT || 3000}`,
      secret: process.env.GUEST_REWARDS_SYNC_SECRET,
    })
    console.log(JSON.stringify({ task: 'guest-rewards-sync', ...result }))
    if (result.failed) process.exitCode = 1
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Rewards sync failed')
    process.exitCode = 1
  }
}
