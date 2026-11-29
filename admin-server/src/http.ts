import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SupabaseClient } from '@supabase/supabase-js'

export type AdminAuth = {
  ok: true
  user: { id: string; email?: string }
  client: SupabaseClient
}

export type HandlerInput = {
  auth: AdminAuth
  url: URL
  params: Record<string, string>
  body: Record<string, unknown>
}

export type HandlerResult = {
  status?: number
  body: unknown
}

const MAX_BODY_BYTES = 1024 * 1024

function configuredOrigins(): string[] {
  return (process.env.ADMIN_ENGINE_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean)
}

function isLocalOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
}

export function isOriginAllowed(origin: string | null | undefined): boolean {
  if (!origin) return true // server-to-server calls have no Origin header
  const normalized = origin.replace(/\/+$/, '')
  return isLocalOrigin(normalized) || configuredOrigins().includes(normalized)
}

export function corsHeaders(origin: string | null | undefined): Record<string, string> {
  if (!origin || !isOriginAllowed(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin.replace(/\/+$/, ''),
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...headers,
  })
  response.end(payload)
}

export async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) {
      throw new Error('Request body too large')
    }
    chunks.push(buffer)
  }
  if (chunks.length === 0) return {}
  const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JSON body')
  }
  return parsed as Record<string, unknown>
}

export function errorBody(error: unknown, fallback = 'Request failed'): { error: string } {
  return { error: error instanceof Error ? error.message : fallback }
}
