// Pure helpers for the D1 change cursor. Kept in .mjs so node:test can cover
// them without a TypeScript loader.

/**
 * @param {{ changes?: Record<string, Array<{ id: string, updated_at: string }>> } | null | undefined} payload
 * @returns {string[]}
 */
export function changedTables(payload) {
  if (!payload?.changes) return [];
  return Object.entries(payload.changes)
    .filter(([, rows]) => Array.isArray(rows) && rows.length > 0)
    .map(([table]) => table);
}

/**
 * @param {number} failures
 * @param {number} [baseMs]
 * @param {number} [maxMs]
 * @returns {number}
 */
export function nextPollDelay(failures, baseMs = 15000, maxMs = 120000) {
  if (!Number.isFinite(failures) || failures <= 0) return baseMs;
  const exponent = Math.min(Math.floor(failures), 4);
  return Math.min(maxMs, baseMs * 2 ** exponent);
}
