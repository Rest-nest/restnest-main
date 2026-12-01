interface D1Result<T = unknown> {
  results: T[]
  success: boolean
  meta?: Record<string, unknown>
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
  ENVIRONMENT?: string
  ALLOWED_ORIGIN?: string
  MEDIA_PUBLIC_BASE_URL?: string
}
