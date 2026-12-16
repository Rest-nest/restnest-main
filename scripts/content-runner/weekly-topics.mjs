// weekly-topics.mjs
//
// The topic-generation half of the autopilot: once per ISO week (Mondays), the
// runner asks Hermes for N Journal topics grounded in the real properties the
// Worker's /admin/content/properties/brief describes, then posts them to the
// runner-gated /admin/content/topics/ingest route. The Worker validates every
// candidate again -- title length and dedupe, a known destination palette, and
// related_property_ids that are real, published, non-hidden properties -- so
// this module only builds the prompt and parses the answer; it never writes the
// queue itself and never trusts the model's output.
//
// Everything that decides what the runner does lives here so it is covered by
// node --test without touching D1, Hermes, or the queue:
//
//   node --test scripts/content-runner/weekly-topics.test.mjs

/** The only destination labels the Worker's ingest accepts (its palette keys). */
export const TOPIC_GEN_DESTINATIONS = ['Kelowna', 'Whistler', 'Sunshine Coast']

/**
 * The Journal's topic rules, kept deliberately short: the Worker's own prompt
 * and validateDraft carry the full brand voice, and this step only has to
 * produce topic ideas that can survive them. The banned phrases listed here
 * are the brand's headline offenders; a topic title that carries one would be
 * thrown back later, so they are excluded at the source.
 */
const TOPIC_GEN_SYSTEM = [
  'You write topic ideas for the RestNest Journal, the editorial arm of RestNest, a British Columbia vacation-rental brand with homes in Kelowna, Whistler and on the Sunshine Coast.',
  'Every topic must be one a guest would actually search while planning a stay in a RestNest home: destination guides, seasonal itineraries, neighbourhood and lake or mountain knowledge, arrival and departure logistics, local food and makers. Nothing unrelated to vacation properties and experiences.',
  'Backlinks: each topic should create a natural reason to link one or more real RestNest property pages. You may only use property ids from the list below -- never invent a property name, a slug, or an id.',
  'Tone: quiet, considered, specific to British Columbia. No marketing superlatives, no exclamation marks, no banned phrases such as luxury, world-class, stunning, breathtaking, seamless, unforgettable, oasis, paradise, hidden gem, one-of-a-kind. Nothing that reads as an advertisement.',
  '"destination" must be exactly one of "Kelowna", "Whistler", "Sunshine Coast", or omitted.',
  'Answer with ONLY a JSON array of topic objects. Each object has the keys: "title" (a specific, searchable title, at least 8 characters), "description" (one or two sentences on what the article covers), "target_keyword" (the primary search phrase), "supporting_keywords" (up to 8 related phrases), "search_intent" ("informational" or "commercial"), "destination" (one of the three or null), "related_property_ids" (property ids from the list below this article would link, or an empty array).',
].join(' ')

/**
 * One property line for the brief. The slug is included because it is the
 * backlink target, and bedrooms/max_guests because group size is the angle a
 * topic usually opens with ("for eight", "for two").
 */
function propertyLine(property = {}) {
  const title = String(property.title ?? '').trim()
  const city = String(property.city ?? '').trim()
  const slug = String(property.slug ?? '').trim()
  const bedrooms = Number(property.bedrooms ?? 0) || null
  const guests = Number(property.max_guests ?? 0) || null
  const parts = [title || '(untitled)', city ? `in ${city}` : '', slug ? `slug: ${slug}` : '', bedrooms ? `${bedrooms} bedroom` : '', guests ? `sleeps ${guests}` : '']
  return `- ${parts.filter(Boolean).join(' · ')} [id: ${String(property.id ?? '').trim() || '?'}]`
}

export function buildTopicPrompt({ properties = [], weeklyTarget = 5, destinations = TOPIC_GEN_DESTINATIONS } = {}) {
  const lines = Array.isArray(properties) ? properties.map(propertyLine).filter((line) => line.includes('[id:')) : []
  const target = Math.min(10, Math.max(1, Math.floor(Number(weeklyTarget) || 5)))
  const user = [
    `Here are the RestNest properties a topic may link (use only these ids):`,
    lines.length > 0 ? lines.join('\n') : '(no properties were supplied; generate destination-guide topics that do not link a property)',
    '',
    `Generate exactly ${target} distinct topic ideas. Do not repeat a title. Today is ${new Date().toISOString().slice(0, 10)}; prefer seasonal relevance for the weeks ahead.`,
    `Allowed destinations: ${destinations.join(', ')}.`,
  ].join('\n')
  return { messages: [{ role: 'system', content: TOPIC_GEN_SYSTEM }, { role: 'user', content: user }], weeklyTarget: target }
}

/**
 * ISO week key like `2026-W51`, computed from the date's own calendar fields
 * so it is immune to the host timezone. The Thursday rule: the ISO week year
 * is the year of the Thursday of that week.
 */
export function isoWeekKey(date) {
  const parsed = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(parsed.getTime())) return ''
  const target = new Date(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()))
  const dayNum = target.getUTCDay() || 7
  target.setUTCDate(target.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((target - yearStart) / 86400000) + 1) / 7)
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** The per-week marker file the runner writes after a successful ingest. */
export function topicMarkerPath(workDir, weekKey) {
  return `${String(workDir ?? '').replace(/\/+$/, '')}/topic-gen-${weekKey}.done`
}

/**
 * The Monday trigger. Topic generation runs once per ISO week; the marker is
 * the idempotency guard, so a restart on the same Monday does not re-run, and
 * the next Monday runs again with a fresh key.
 */
export function shouldRunTopicGen({ now = new Date(), hasMarker = false } = {}) {
  const day = new Date(now).getDay()
  if (day !== 1) return { run: false, reason: `not Monday (weekday ${day})` }
  if (hasMarker) return { run: false, reason: 'topics for this ISO week are already generated' }
  return { run: true, reason: 'Monday with no marker for this ISO week' }
}

/**
 * Extract the JSON array out of whatever prose the model wrapped it in. The
 * bracket scan tolerates a leading sentence or a trailing apology; anything
 * that still does not parse is a failure rather than a guess.
 */
export function parseTopics(text) {
  const raw = String(text ?? '').trim()
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start === -1 || end === -1 || end <= start) return { ok: false, error: 'the answer carried no JSON array' }
  let parsed
  try {
    parsed = JSON.parse(raw.slice(start, end + 1))
  } catch (error) {
    return { ok: false, error: `the JSON array did not parse: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (!Array.isArray(parsed)) return { ok: false, error: 'the JSON value was not an array' }
  const topics = parsed.filter((item) => item && typeof item === 'object' && typeof item.title === 'string')
  if (topics.length === 0) return { ok: false, error: 'the array carried no topic objects with a title' }
  return { ok: true, topics }
}
