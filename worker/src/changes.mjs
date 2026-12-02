// Polling primitive that replaces Supabase Realtime for D1.
//
// Realtime cannot observe D1, so clients poll a change cursor built from each
// table's `updated_at` column. Only tables with an `updated_at` column and a
// stable id column are exposed.

export const CHANGE_TABLES = {
  properties: 'id',
  experiences: 'id',
  experience_images: 'id',
  blog_posts: 'id',
  amenities: 'id',
  bookings: 'id',
  guests: 'id',
  owners: 'id',
  owner_properties: 'id',
  accounting_invoices: 'id',
  accounting_expenses: 'id',
  accounting_payouts: 'id',
  accounting_owners: 'id',
  accounting_houses: 'id',
  accounting_bookings: 'id',
  guest_interests: 'id',
  locations: 'id',
  seo_settings: 'id',
  subscribers: 'id',
  tenant_content: 'id',
  tenant_page_content: 'id',
  tenants: 'id',
  admin_user_roles: 'user_id',
  users: 'id',
}

export const DEFAULT_CHANGE_TABLES = [
  'properties',
  'experiences',
  'blog_posts',
  'amenities',
  'bookings',
  'guests',
  'owners',
]

/**
 * @param {string | null | undefined} value Comma-separated table names.
 * @returns {string[]}
 */
export function resolveChangeTables(value) {
  if (!value || typeof value !== 'string') return [...DEFAULT_CHANGE_TABLES]
  const requested = value.split(',').map((name) => name.trim()).filter(Boolean)
  const unique = [...new Set(requested)].filter((name) => Object.hasOwn(CHANGE_TABLES, name))
  return unique.length ? unique : [...DEFAULT_CHANGE_TABLES]
}

/**
 * @param {string | null | undefined} value
 * @param {Date} [now]
 * @returns {string | null} Normalized ISO cursor, or null when unparseable.
 */
export function parseSince(value, now = new Date()) {
  if (!value) return now.toISOString()
  const timestamp = Date.parse(value)
  if (Number.isNaN(timestamp)) return null
  return new Date(timestamp).toISOString()
}

/**
 * @param {string} table
 * @param {string} since
 * @param {number} limit
 * @returns {{ table: string, sql: string, params: unknown[] } | null}
 */
export function changesQuery(table, since, limit) {
  const idColumn = CHANGE_TABLES[table]
  if (!idColumn) return null
  return {
    table,
    // julianday() parses ISO offsets and fractional seconds, so cursors compare
    // chronologically even when stored timestamps use `+00:00` instead of `Z`.
    sql: `SELECT "${idColumn}" AS id, updated_at FROM "${table}" WHERE julianday(updated_at) > julianday(?) ORDER BY julianday(updated_at) ASC LIMIT ?`,
    params: [since, limit],
  }
}
