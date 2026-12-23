interface D1Result<T = unknown> {
  results: T[]
  success: boolean
  meta?: Record<string, unknown>
  // The runtime's own failure text. Declared `unknown` rather than `string` on purpose:
  // it has been seen as a string and as an object with `message`/`code`, and no staging
  // log line has yet settled which shape the 2026-12-13 limit event used.
  // src/d1-error.mjs reads both.
  error?: unknown
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = unknown>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
  first<T = unknown>(): Promise<T | null>
}

interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>
}

interface R2Bucket {
  put(key: string, value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob | null, options?: Record<string, unknown>): Promise<R2Object>
  get(key: string): Promise<R2ObjectBody | null>
  delete(key: string): Promise<void>
}

interface R2Object {
  key: string
  size: number
  etag: string
  httpMetadata?: { contentType?: string }
}

interface R2ObjectBody extends R2Object {
  body: ReadableStream
  arrayBuffer(): Promise<ArrayBuffer>
  text(): Promise<string>
}

interface Env {
  DB: D1Database
  MEDIA?: R2Bucket
  restnest_staging_media?: R2Bucket
  ENVIRONMENT?: string
  // RN-S6: one name only. A comma-separated list of bare http(s) origins; entries
  // that are not one are dropped by parseAllowedOrigins() rather than trusted.
  ALLOWED_ORIGINS?: string
  MEDIA_PUBLIC_BASE_URL?: string
  // RN-S5's last half: the hostname of the cookieless media origin, bare (a pasted
  // URL is normalised, but this is a host and not a base). Empty or absent means the
  // media host gate is off and every request routes as before. Plain [vars], not a
  // secret — it grants nothing, it *removes* routes.
  MEDIA_HOST?: string
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  HOSTAWAY_CLIENT_ID?: string
  HOSTAWAY_CLIENT_SECRET?: string
  GUEST_PORTAL_EMAIL_PROVIDER?: string
  RESEND_API_KEY?: string
  MAILGUN_API_KEY?: string
  MAILGUN_DOMAIN?: string
  MAILGUN_REGION?: string
  GUEST_PORTAL_FROM_EMAIL?: string
  GUEST_PORTAL_OTP_SECRET?: string
  GUEST_PORTAL_ORIGIN?: string
  PUBLIC_ADMIN_ORIGIN?: string
  RESET_FROM_EMAIL?: string
  // Content automation: the HudsAI runner on the VPS authenticates with this
  // rather than a session cookie, and an unset token refuses runner calls with
  // 503 instead of accepting them. Revalidation only runs when both of the
  // REVALIDATE_* values are configured; the Worker never guesses an origin.
  HUDS_RUNNER_TOKEN?: string
  REVALIDATE_API_ORIGIN?: string
  REVALIDATE_SECRET?: string
  GUEST_PORTAL_HISTORY_ENABLED?: string
  GUEST_PORTAL_SETTINGS_ENABLED?: string
  GUEST_PORTAL_LOCAL_TEST_INQUIRY_ID?: string
  NODE_ENV?: string
}
