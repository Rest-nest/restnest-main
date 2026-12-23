// publication-executor.mjs
//
// The Supabase half of the phase-7 publish bridge. On production the site reads
// Supabase blog_posts, the Worker holds no Supabase credential (D-020), and the
// Worker's publication claim hands the runner the fully computed blog_posts row:
// content, byline, cover, dates -- everything the staging publish would have
// written to D1 in one request. This module writes that row to Supabase REST and
// proves the write, because the runner is the only process that holds the
// Supabase service key.
//
// Idempotency is structural, not hoped for: the upsert merges on the unique
// slug and the confirm reads the row back by slug, so a runner that died after
// the write but before reporting -- the case the Worker's stale-claim reaper
// returns to the queue -- re-runs the same merge and re-confirms the same row.
// A lost complete-report therefore retries, never double-publishes.

/** The PostgREST url for a table under a Supabase REST base, or null when the
 * base is not an https URL. https is enforced here as well as in readConfig:
 * the service key must never travel the loopback HTTP path. */
export function supabaseRestUrl(base, table, query = '') {
  const origin = String(base ?? '').replace(/\/+$/, '')
  if (!origin || !/^https:\/\//i.test(origin)) return null
  return `${origin}/rest/v1/${table}${query}`
}

/** PostgREST expects the key in both places: `apikey` for the gateway, the
 * Authorization header for the service role itself. */
export function supabaseHeaders(key) {
  return {
    Accept: 'application/json',
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  }
}

/** Which upsert failures a retry can fix. A 4xx is the contract talking -- an
 * unknown column, a missing unique constraint on slug -- and re-sending it just
 * spends an attempt faster; 429 and 5xx are the other side being busy or down. */
export function isSupabaseRetryable(status) {
  return status === 429 || status >= 500
}

/**
 * Write one blog_posts row and prove it. The upsert is `merge-duplicates` on
 * `slug` with the full payload, so a first publish inserts and a retry replaces
 * the conflicting row wholesale -- and carries the D1 mirror's id onto the
 * Supabase row, which is what keeps the two sides reconcilable forever. The
 * confirm is a separate GET by slug: the row the database actually holds, not
 * the row the write said it took.
 *
 * Returns `{ ok: true, confirmed }` or `{ ok: false, error, retryable }` --
 * never throws, because the caller reports the outcome to the Worker and the
 * Worker decides whether the job re-queues or fails.
 */
export async function publishBlogPost({ url, key, timeoutMs = 30_000, blogPost, fetchImpl = fetch }) {
  const slug = typeof blogPost?.slug === 'string' ? blogPost.slug : ''
  if (!slug) return { ok: false, error: 'the blog_post payload carries no slug', retryable: false }
  const upsertUrl = supabaseRestUrl(url, 'blog_posts', '?on_conflict=slug')
  if (!upsertUrl) return { ok: false, error: `SUPABASE_URL is not an https url`, retryable: false }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const describe = (error) => (error.name === 'AbortError'
    ? `supabase did not answer within ${Math.round(timeoutMs / 1000)}s`
    : `supabase request failed: ${error.message}`)
  try {
    let response
    try {
      response = await fetchImpl(upsertUrl, {
        method: 'POST',
        headers: { ...supabaseHeaders(key), Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify(blogPost),
        signal: controller.signal,
      })
    } catch (error) {
      return { ok: false, error: describe(error), retryable: true }
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}))
      const detail = JSON.stringify(body).slice(0, 240)
      return {
        ok: false,
        error: `supabase upsert returned ${response.status}${detail ? `: ${detail}` : ''}`,
        retryable: isSupabaseRetryable(response.status),
      }
    }

    const confirmUrl = supabaseRestUrl(url, 'blog_posts', `?select=id,slug,status,publish_date&slug=eq.${encodeURIComponent(slug)}`)
    let rows
    try {
      const confirmed = await fetchImpl(confirmUrl, {
        headers: { Accept: 'application/json', apikey: key, Authorization: `Bearer ${key}` },
        signal: controller.signal,
      })
      if (!confirmed.ok) {
        return {
          ok: false,
          error: `supabase confirm returned ${confirmed.status} after a successful upsert`,
          retryable: true,
        }
      }
      rows = await confirmed.json().catch(() => null)
    } catch (error) {
      return { ok: false, error: describe(error), retryable: true }
    }
    const row = Array.isArray(rows) ? rows[0] : null
    if (!row || String(row.slug ?? '') !== slug) {
      return { ok: false, error: 'the post is not visible by slug after the upsert', retryable: true }
    }
    if (String(row.status ?? '') !== 'Published') {
      return { ok: false, error: `the post reads status "${String(row.status ?? '')}" instead of Published`, retryable: true }
    }
    return {
      ok: true,
      confirmed: {
        id: String(row.id ?? ''),
        slug: String(row.slug),
        status: String(row.status),
        publish_date: row.publish_date ?? null,
      },
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * How many posts already went live on a calendar day -- the PUBLISH_PER_DAY
 * pacing query. Counts rows whose publish_date equals the day and whose
 * status is Published, so the runner holds the queue when the day's limit is
 * reached. Like publishBlogPost it never throws; a count it could not prove
 * is a hold, because a publish must never go out when the limit is unknown.
 */
export async function countPublishedOn({ url, key, date, timeoutMs = 30_000, fetchImpl = fetch }) {
  const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ''
  if (!day) return { ok: false, error: 'no date to count against' }
  const countUrl = supabaseRestUrl(url, 'blog_posts', `?select=id&publish_date=eq.${encodeURIComponent(day)}&status=eq.Published`)
  if (!countUrl) return { ok: false, error: 'SUPABASE_URL is not an https url' }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const describe = (error) => (error.name === 'AbortError'
    ? `supabase did not answer within ${Math.round(timeoutMs / 1000)}s`
    : `supabase request failed: ${error.message}`)
  try {
    let response
    try {
      response = await fetchImpl(countUrl, { headers: supabaseHeaders(key), signal: controller.signal })
    } catch (error) {
      return { ok: false, error: describe(error) }
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}))
      const detail = JSON.stringify(body).slice(0, 160)
      return { ok: false, error: `supabase count returned ${response.status}${detail ? `: ${detail}` : ''}` }
    }
    const rows = await response.json().catch(() => null)
    if (!Array.isArray(rows)) return { ok: false, error: 'the count answer was not a row list' }
    return { ok: true, count: rows.length, date: day }
  } finally {
    clearTimeout(timer)
  }
}
