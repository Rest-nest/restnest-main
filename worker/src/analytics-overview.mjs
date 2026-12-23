// Analytics roll-ups computed straight from the event tables.
//
// The Supabase-era overview read `analytics_daily_aggregates`, a table that was
// never created in D1 and that nothing in this repository computes, so the admin
// Analytics panel had no data source even where the route existed. This module
// derives the same numbers from the two tables the public site actually writes —
// `page_views` (index.ts handleAnalyticsEvent) and `analytics_events` — so the
// panel reflects real traffic with no roll-up job to schedule or backfill.
//
// Kept separate from index.ts for the same reason as changes.mjs: the SQL is
// built here and executed by the handler, so both are testable against an
// in-memory database without a Worker runtime.

import { normalizeMediaHost } from './media-type.mjs'

export const DEFAULT_WINDOW_DAYS = 30
export const MAX_WINDOW_DAYS = 365

/**
 * Referrers are grouped by URL in SQL and reduced to hosts in JS, so more raw
 * rows are fetched than the panel shows — otherwise one page on a busy referrer
 * could crowd out every other source.
 */
export const RAW_REFERRER_ROWS = 200

/** Hosts that count as self-refererral instead of a traffic source. */
const INTERNAL_HOST_SUFFIXES = ['restnest.ca', 'workers.dev', 'localhost']

/**
 * The media origin (RN-S5's last half) has to join this list explicitly rather than
 * inherit it, because the suffixes above happen to cover the *staging* name
 * (`media-staging.restnest.ca` is under `restnest.ca`) and would silently not cover a
 * production media host on another zone. A referrer pointing at a byte-serving hostname
 * is our own page loading an image, not a source; showing it as one would invent traffic
 * in a panel whose whole rule is that it reports only what it measures.
 *
 * @param {{ MEDIA_HOST?: string, MEDIA_PUBLIC_BASE_URL?: string }} [env]
 * @returns {string[]} hostnames to treat as internal for this deployment
 */
export function mediaInternalHosts(env) {
  const hosts = new Set()
  const direct = normalizeMediaHost(env?.MEDIA_HOST)
  if (direct) hosts.add(direct)
  const base = typeof env?.MEDIA_PUBLIC_BASE_URL === 'string' ? env.MEDIA_PUBLIC_BASE_URL.trim() : ''
  if (base) {
    try {
      const host = normalizeMediaHost(new URL(base).hostname)
      if (host) hosts.add(host)
    } catch {
      // A malformed base is a configuration problem the media routes themselves
      // surface; it is not a reason to guess at a referrer classification.
    }
  }
  return [...hosts]
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * @param {Date} date
 * @returns {string} Calendar day in UTC, which is how `date()` buckets the rows.
 */
function utcDay(date) {
  return date.toISOString().slice(0, 10)
}

/** @param {string} day YYYY-MM-DD @param {number} delta whole days */
function shiftDay(day, delta) {
  const date = new Date(`${day}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + delta)
  return utcDay(date)
}

/** Inclusive span in whole days, which is how the panel labels a window. */
function spanDays(start, end) {
  return Math.round((Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / 86_400_000) + 1
}

function validDate(value) {
  return typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
    ? value
    : null
}

/**
 * Resolve the reporting window. `from`/`to` win over `days`; anything malformed
 * falls back to the default window rather than erroring, because a bad query
 * string should not turn the whole panel red. The span is clamped to
 * MAX_WINDOW_DAYS so a hand-edited URL cannot ask for every row ever recorded.
 *
 * @param {{ days?: string | null, from?: string | null, to?: string | null }} [input]
 * @param {Date} [now]
 * @returns {{ startDate: string, endDate: string, days: number }}
 */
export function resolveRange(input = {}, now = new Date()) {
  const today = utcDay(now)
  const from = validDate(input.from)
  const to = validDate(input.to)

  let startDate
  let endDate
  if (from && to) {
    startDate = from <= to ? from : to
    endDate = from <= to ? to : from
  } else if (from) {
    startDate = from
    endDate = from > today ? from : today
  } else {
    endDate = to ?? today
    const requestedDays = Number.parseInt(input.days ?? '', 10)
    const days = Number.isFinite(requestedDays)
      ? Math.min(MAX_WINDOW_DAYS, Math.max(1, requestedDays))
      : DEFAULT_WINDOW_DAYS
    startDate = shiftDay(endDate, -(days - 1))
  }

  if (spanDays(startDate, endDate) > MAX_WINDOW_DAYS) {
    startDate = shiftDay(endDate, -(MAX_WINDOW_DAYS - 1))
  }
  return { startDate, endDate, days: spanDays(startDate, endDate) }
}

/**
 * Every query is one grouped pass over an event table, so the payload stays
 * small even when the window covers most of the table. The window is always
 * bound as a parameter, never interpolated.
 *
 * @param {{ startDate: string, endDate: string }} range
 * @param {{ pages?: number, events?: number, countries?: number }} [limits]
 */
export function overviewQueries(range, limits = {}) {
  const window = [range.startDate, range.endDate]
  const pageLimit = limits.pages ?? 12
  const eventLimit = limits.events ?? 10
  const countryLimit = limits.countries ?? 20
  // Per-row distinct visitors, so the pages and locations tables show the same
  // number the totals do instead of a second, differently-scoped count.
  const distinctVisitors = `COUNT(DISTINCT CASE WHEN COALESCE(visitor_id, '') <> '' THEN visitor_id END)`
  return {
    pageTotals: {
      sql: `SELECT COUNT(*) AS views,
                   ${distinctVisitors} AS visitors,
                   COUNT(DISTINCT CASE WHEN COALESCE(session_id, '') <> '' THEN session_id END) AS sessions,
                   MAX(viewed_at) AS last_event_at
            FROM "page_views"
            WHERE date(viewed_at) BETWEEN ? AND ?`,
      params: window,
    },
    daily: {
      sql: `SELECT date(viewed_at) AS date,
                   COUNT(*) AS views,
                   ${distinctVisitors} AS visitors
            FROM "page_views"
            WHERE date(viewed_at) BETWEEN ? AND ?
            GROUP BY date(viewed_at)
            ORDER BY date(viewed_at) ASC`,
      params: window,
    },
    pages: {
      sql: `SELECT page_path AS key, COUNT(*) AS value, MAX(page_title) AS title,
                   ${distinctVisitors} AS visitors
            FROM "page_views"
            WHERE date(viewed_at) BETWEEN ? AND ?
            GROUP BY page_path
            ORDER BY value DESC, key ASC
            LIMIT ?`,
      params: [...window, pageLimit],
    },
    sources: {
      sql: `SELECT referrer AS key, COUNT(*) AS value
            FROM "page_views"
            WHERE date(viewed_at) BETWEEN ? AND ? AND COALESCE(referrer, '') <> ''
            GROUP BY referrer
            ORDER BY value DESC, key ASC
            LIMIT ${RAW_REFERRER_ROWS}`,
      params: window,
    },
    // `country` comes from CF-IPCountry; the tracker binds `city` to NULL, so
    // geography stops at the country level. Grouping is case-folded because the
    // column also receives hand-imported and legacy rows, and 'ca' next to 'CA'
    // would read as two countries.
    countries: {
      sql: `SELECT UPPER(country) AS key, COUNT(*) AS value, ${distinctVisitors} AS visitors
            FROM "page_views"
            WHERE date(viewed_at) BETWEEN ? AND ? AND COALESCE(country, '') <> ''
            GROUP BY UPPER(country)
            ORDER BY value DESC, key ASC
            LIMIT ?`,
      params: [...window, countryLimit],
    },
    eventTotals: {
      sql: `SELECT COUNT(*) AS events,
                   ${distinctVisitors} AS visitors,
                   MAX(occurred_at) AS last_event_at
            FROM "analytics_events"
            WHERE date(occurred_at) BETWEEN ? AND ?`,
      params: window,
    },
    eventNames: {
      sql: `SELECT event_name AS key, COUNT(*) AS value
            FROM "analytics_events"
            WHERE date(occurred_at) BETWEEN ? AND ?
            GROUP BY event_name
            ORDER BY value DESC, key ASC
            LIMIT ?`,
      params: [...window, eventLimit],
    },
    // Cross-source distinct visitors. SUM of the two per-table counts would
    // double-count every visitor that both viewed a page and fired an event.
    visitors: {
      sql: `SELECT COUNT(*) AS visitors FROM (
              SELECT visitor_id FROM "page_views"
               WHERE date(viewed_at) BETWEEN ? AND ? AND COALESCE(visitor_id, '') <> ''
              UNION
              SELECT visitor_id FROM "analytics_events"
               WHERE date(occurred_at) BETWEEN ? AND ? AND COALESCE(visitor_id, '') <> ''
            )`,
      params: [...window, ...window],
    },
  }
}

/**
 * A referrer is a URL, not a source name: reduce it to the host that sent the
 * visit so `/from/google/one` and `/from/google/two` count once. SQLite has no
 * URL parser, so the reduction happens here instead of in the query.
 *
 * @param {unknown} value
 * @param {string[]} [extraInternalHosts] hostnames (exact) that also count as self-refererral
 * @returns {string}
 */
export function referrerHost(value, extraInternalHosts = []) {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return '(direct)'
  let parsed
  try {
    parsed = new URL(raw)
  } catch {
    // Browsers only send absolute URLs; anything else is stored data worth
    // seeing rather than silently discarding.
    return raw.slice(0, 80)
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  if (!host) return '(internal)'
  if (extraInternalHosts.includes(host)) return '(internal)'
  return INTERNAL_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
    ? '(internal)'
    : host
}

/**
 * Collapse the grouped referrer rows into ranked sources.
 *
 * @param {Array<{ key: string | null, value: number }>} rows
 * @param {number} [limit]
 * @param {string[]} [extraInternalHosts]
 */
export function rankSources(rows, limit = 10, extraInternalHosts = []) {
  const totals = new Map()
  for (const row of rows ?? []) {
    const host = referrerHost(row.key, extraInternalHosts)
    totals.set(host, (totals.get(host) ?? 0) + Number(row.value ?? 0))
  }
  return [...totals.entries()]
    // Binary (codepoint) order, not localeCompare: SQLite's `ORDER BY key ASC` in
    // the other queries uses BINARY collation, and ICU differs between the Node
    // test runner and the Workers runtime, so a locale-aware tie-break would rank
    // the same data differently depending on where the Worker happened to run.
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, limit)
    .map(([key, value]) => ({ key, value }))
}

/**
 * Shape the query results into the payload the admin panel renders. Nothing is
 * estimated: where a table or a column has no data the metric is 0 or empty, and
 * `meta.errors` records which queries failed rather than hiding them as zeroes.
 *
 * @param {{
 *   range: { startDate: string, endDate: string, days: number },
 *   pageTotals?: Record<string, unknown> | null,
 *   daily?: Array<Record<string, unknown>>,
 *   pages?: Array<Record<string, unknown>>,
 *   sources?: Array<Record<string, unknown>>,
 *   countries?: Array<Record<string, unknown>>,
 *   eventTotals?: Record<string, unknown> | null,
 *   eventNames?: Array<Record<string, unknown>>,
 *   visitors?: Record<string, unknown> | null,
 *   errors?: Record<string, string>,
 *   sourceLimit?: number,
 *   internalHosts?: string[],
 *   generatedAt?: string,
 * }} parts
 */
export function buildOverview(parts) {
  const { range, pageTotals, eventTotals, visitors } = parts
  const pageViews = Number(pageTotals?.views ?? 0)
  const events = Number(eventTotals?.events ?? 0)
  const lastEventAt = pageTotals?.last_event_at ?? eventTotals?.last_event_at ?? null
  return {
    range: { startDate: range.startDate, endDate: range.endDate },
    firstParty: {
      events,
      // The union count is the honest number; fall back to page-view visitors
      // only when analytics_events is unavailable (migration 0007 not applied).
      uniqueVisitors: visitors ? Number(visitors.visitors ?? 0) : Number(pageTotals?.visitors ?? 0),
      pageViews,
      sessions: Number(pageTotals?.sessions ?? 0),
      topEvents: (parts.eventNames ?? []).map((row) => ({ key: String(row.key ?? ''), value: Number(row.value ?? 0) })),
      topPages: (parts.pages ?? []).map((row) => ({
        key: String(row.key ?? ''),
        value: Number(row.value ?? 0),
        visitors: Number(row.visitors ?? 0),
        title: typeof row.title === 'string' ? row.title : null,
      })),
      sources: rankSources(parts.sources ?? [], parts.sourceLimit ?? 10, parts.internalHosts ?? []),
    },
    // Geography stops at the country: the tracker records CF-IPCountry, never a
    // city, so the panel's location table has a country column and no city.
    countries: (parts.countries ?? []).map((row) => ({
      key: String(row.key ?? '').toUpperCase(),
      value: Number(row.value ?? 0),
      visitors: Number(row.visitors ?? 0),
    })),
    daily: (parts.daily ?? []).map((row) => ({
      date: String(row.date ?? ''),
      views: Number(row.views ?? 0),
      visitors: Number(row.visitors ?? 0),
    })),
    thirdParty: {
      metrics: [],
      note: 'No GA4, Search Console or Meta credential is configured on the Worker, so no provider metric is shown. Third-party values stay provider-labelled and are never added to the first-party totals above.',
    },
    integrations: [
      {
        provider: 'first_party',
        status: pageViews > 0 ? 'collecting' : 'idle',
        last_sync_at: lastEventAt ?? null,
        last_success_at: lastEventAt ?? null,
        last_error: null,
      },
    ],
    syncJobs: [],
    meta: {
      generated_at: parts.generatedAt ?? new Date().toISOString(),
      window_days: range.days,
      timezone: 'UTC',
      sources: ['page_views', 'analytics_events'],
      // The tracker's INSERT omits duration_seconds and ip_address entirely and
      // binds city to a literal NULL, so time-on-page, bounce rate and city are
      // reported as unavailable instead of being approximated from other columns.
      unavailable: ['avg_duration_seconds', 'bounce_rate', 'city'],
      errors: parts.errors ?? {},
    },
  }
}
