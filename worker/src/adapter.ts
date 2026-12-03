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

export function createD1Adapter(db: D1Database): D1Adapter {
  return {
    async all<T = unknown>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await db.prepare(sql).bind(...params).all<T>()
      if (!result.success) throw new Error('D1 query failed')
      return result.results ?? []
    },
    async run(sql: string, params: unknown[] = []): Promise<number> {
      const result = await db.prepare(sql).bind(...params).run()
      if (!result.success) throw new Error('D1 statement failed')
      const changes = (result.meta as { changes?: number } | undefined)?.changes
      return typeof changes === 'number' ? changes : 0
    },
    async first<T = unknown>(sql: string, params: unknown[] = []): Promise<T | null> {
      const result = await db.prepare(sql).bind(...params).first<T>()
      return result ?? null
    },
    async batch(statements: D1Statement[]): Promise<void> {
      if (statements.length === 0) return
      const prepared = statements.map((statement) =>
        db.prepare(statement.sql).bind(...(statement.params ?? [])),
      )
      const results = await db.batch(prepared)
      if (results.some((result) => !result.success)) throw new Error('D1 batch failed')
    },
  }
}
