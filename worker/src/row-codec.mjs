// Column codecs for D1 rows.
//
// D1 has no array or object type, so list- and map-valued columns are stored as
// JSON text. Writes already serialize them; without a matching parse on read the
// API hands back a string and clients that treat the field as a list throw. The
// public endpoints normalized each column by hand, /admin/rows/:table did not,
// which is what made the blog manager crash on `post.tags.map`.
//
// Keep the map here rather than inlining JSON.parse at every call site: one place
// decides which columns are structured and what a bad value means.

/**
 * Table -> structured column -> expected shape.
 *
 * Shapes were surveyed on the imported staging snapshot, not guessed:
 * blog_posts.tags 39/39 JSON arrays; experiences.inclusions 75 arrays + 1 blank +
 * 1 null; guests.tags and guests.desired_features 123/123 blank (so the blank rule
 * below is what those screens see today); properties.amenities blank,
 * owner_documents / image_category_config / where_youll_sleep 43/43 JSON arrays,
 * and properties.location 42/42 JSON *objects* — hence the 'any' kind for it.
 */
export const JSON_COLUMNS = {
  blog_posts: { tags: 'array' },
  experiences: { inclusions: 'array' },
  guests: { tags: 'array', desired_features: 'array' },
  properties: {
    amenities: 'array',
    owner_documents: 'array',
    image_category_config: 'array',
    where_youll_sleep: 'array',
    location: 'any',
  },
}

/**
 * Copy of `row` with structured columns decoded. A blank list column becomes an
 * empty array, because that is how "no values" is stored in D1. Null, non-JSON
 * text and shape mismatches are left exactly as they are in the database: legacy
 * free text in a tags column is data, and silently emptying it would hide it.
 */
export function parseJsonColumns(table, row) {
  const columns = JSON_COLUMNS[table]
  if (!columns || !row || typeof row !== 'object') return row
  const result = { ...row }
  for (const [column, kind] of Object.entries(columns)) {
    const value = result[column]
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed === '') {
      if (kind === 'array') result[column] = []
      continue
    }
    try {
      const parsed = JSON.parse(trimmed)
      if (kind === 'array' ? Array.isArray(parsed) : true) result[column] = parsed
    } catch {
      // Not JSON — leave the stored text for the client to show as-is.
    }
  }
  return result
}

/** Parse every row of a list response. */
export function parseJsonRows(table, rows) {
  if (!JSON_COLUMNS[table] || !Array.isArray(rows)) return rows
  return rows.map((row) => parseJsonColumns(table, row))
}
