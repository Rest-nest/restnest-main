export interface D1Adapter {
  all<T = unknown>(sql: string, params?: unknown[]): Promise<T[]>
  run(sql: string, params?: unknown[]): Promise<void>
}

export function createD1Adapter(db: D1Database): D1Adapter {
  return {
    async all<T = unknown>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await db.prepare(sql).bind(...params).all<T>()
      if (!result.success) throw new Error('D1 query failed')
      return result.results ?? []
    },
    async run(sql: string, params: unknown[] = []): Promise<void> {
      const result = await db.prepare(sql).bind(...params).run()
      if (!result.success) throw new Error('D1 statement failed')
    },
  }
}
