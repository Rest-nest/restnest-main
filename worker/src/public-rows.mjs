// What the public API may say about a property, and which properties it may
// mention at all.
//
// Both halves were missing. `/api/properties` was `SELECT * FROM properties`
// with no `status` or `hidden` predicate, so an anonymous caller got the
// private columns and the unpublished rows: measured on staging 2026-12-05 with
// `?limit=100`, 42 rows came back of which 2 were `status='Draft'`
// (`the-alder-and-birch-house`, `campbell-rd`) and 7 were `hidden=1`
// (`balicasa`, `Villa-Serena`, `sunset-lake-retreat`, `kadenwood-1..4`), and the
// payload carried `street_address` ("7190 Brent Rd" on `catbird-house`),
// `maps_link`, `owner_email`, `owner_phone`, `owner_documents` and `pid`. The
// default `limit` is 20, which is why a spot check can read as clean: the first
// 20 rows in `display_order` happened to be public. The same query says 40 rows
// are `Published` and exactly 33 survive this predicate.
//
// The column list below is not a judgement about what *might* be sensitive. It
// is what the public site actually reads. `SELECT *` on the live table returns
// 39 columns; the 8 dropped here have zero references anywhere under
// `restnest-nextjs/src` (grep counts, same date):
//
//   owner_name 0, owner_email 0, owner_phone 0, owner_documents 0,
//   street_address 0, maps_link 0, pid 0, postal_code 0
//
// so dropping them costs no page anything. Everything else is kept, including
// three columns that look private but are load-bearing rather than incidental:
//
//   license_number      rendered on the property page (properties/[slug]/page.tsx:561)
//                       so a guest can verify the provincial registration.
//   hostaway_listing_id the checkout quote route needs it to build the booking
//                       request (checkout-quote/route.ts:54,71).
//   location            {name, latitude, longitude} — the map component draws it.
//                       It is town-level, not the door; `street_address` is the
//                       door, and it is gone.
//
// `created_at` / `updated_at` are public too because the site sorts and emits
// them: `lib/restnest-api.ts:62,104` orders listings by `created_at`, and
// `app/sitemap.ts:109` builds each property URL's `lastModified` from
// `updated_at`. A column list that broke those would be a worse leak-free page
// set, not a safer one.
//
// The list is an allowlist on purpose. A column added to `properties` in some
// future migration is invisible to anonymous callers until someone puts it here
// and says why.

/** Columns an anonymous caller may receive. */
export const PUBLIC_PROPERTY_COLUMNS = Object.freeze([
  'id',
  'title',
  'slug',
  'location',
  'price_per_night',
  'max_guests',
  'bedrooms',
  'bathrooms',
  'square_footage',
  'amenities',
  'overview_content',
  'bedrooms_content',
  'pricing_content',
  'featured_image_url',
  'is_featured',
  'status',
  'hidden',
  'price_type',
  'display_order',
  'is_extraordinary',
  'hostaway_connected',
  'hostaway_listing_id',
  'city',
  'state',
  'country',
  'license_number',
  'image_category_config',
  'where_youll_sleep',
  'is_password_protected',
  'created_at',
  'updated_at',
])

/**
 * Columns that exist on the table and are for staff only. Kept as its own list
 * so a test can assert the two never overlap and that nothing is added to the
 * public side by accident.
 */
export const ADMIN_ONLY_PROPERTY_COLUMNS = Object.freeze([
  'owner_name',
  'owner_email',
  'owner_phone',
  'owner_documents',
  'street_address',
  'maps_link',
  'pid',
  'postal_code',
])

/**
 * The row-level gate. `hidden` is compared both ways because D1 stores it as 0
 * or 1 and the import left NULLs behind, and `NULL = 0` is NULL — which would
 * drop every row if written naively.
 *
 * `status` is matched case-exactly against 'Published'. That is not a typo and
 * not fragile-by-accident: the staging table holds 'Published' (40) and 'Draft'
 * (2) and nothing else, and SQLite's `=` is case-sensitive for TEXT, so a row
 * someone types as 'published' is treated as unpublished. That fails closed —
 * an odd-cased row disappears from the public site rather than appearing on it
 * early — which is the right direction for a gate.
 */
export const PUBLIC_PROPERTY_PREDICATE = `"status" = 'Published' AND ("hidden" IS NULL OR "hidden" = 0)`

/** Quoted, ordered column list for a SELECT. */
export function publicPropertyColumnList() {
  return PUBLIC_PROPERTY_COLUMNS.map((column) => `"${column}"`).join(', ')
}

/**
 * Error body for a public route.
 *
 * The public handlers used to interpolate the D1 message, which tells an
 * anonymous caller which table or column it tripped over — the second half of
 * RN-S2. Admin routes keep the detail, because an operator reading their own
 * dashboard needs it.
 */
export function publicQueryError() {
  return { error: 'query_failed' }
}
