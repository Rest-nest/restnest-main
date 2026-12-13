import { d1FailureText } from './d1-error.mjs'

export interface D1Statement {
  sql: string
  params?: unknown[]
}

export interface D1Adapter {
  all<T = unknown>(sql: string, params?: unknown[]): Promise<T[]>
  first<T = unknown>(sql: string, params?: unknown[]): Promise<T | null>
  run(sql: string, params?: unknown[]): Promise<number>
  batch(statements: D1Statement[]): Promise<void>
}

// Every failure path below used to throw a fixed string and drop `result.error` on the
// floor. That is the reason the 2026-12-13 staging limit event stayed a diagnosis: over
// quota and dropped-table produced the same `query_failed` body, and the only place the
// real D1 text existed was a Cloudflare dashboard nobody could read without the operator's
// token. The text is now kept. What it *means* is decided in src/d1-error.mjs, which
// fails closed -- an unrecognised failure still arrives here as a 500, it just arrives
// with the message attached.
export function createD1Adapter(db: D1Database): D1Adapter {
  return {
    async all<T = unknown>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await db.prepare(sql).bind(...params).all<T>()
      if (!result.success) throw new Error(d1FailureText('query', result.error))
      return result.results ?? []
    },
    async run(sql: string, params: unknown[] = []): Promise<number> {
      const result = await db.prepare(sql).bind(...params).run()
      if (!result.success) throw new Error(d1FailureText('statement', result.error))
      const changes = (result.meta as { changes?: number } | undefined)?.changes
      return typeof changes === 'number' ? changes : 0
    },
    async first<T = unknown>(sql: string, params: unknown[] = []): Promise<T | null> {
      // No success flag to inspect: the runtime resolves to the row or null and throws on
      // failure, so the detail already travels inside the throw and there is nothing here
      // to preserve. Left alone rather than given a check that cannot fire.
      const result = await db.prepare(sql).bind(...params).first<T>()
      return result ?? null
    },
    async batch(statements: D1Statement[]): Promise<void> {
      if (statements.length === 0) return
      const prepared = statements.map((statement) =>
        db.prepare(statement.sql).bind(...(statement.params ?? [])),
      )
      const results = await db.batch(prepared)
      // `find`, not `some`: reporting which statement failed is the whole point of keeping
      // the text, and `some` discards the one element that has it.
      const failed = results.find((result) => !result.success)
      if (failed) throw new Error(d1FailureText('batch', failed.error))
    },
  }
}
