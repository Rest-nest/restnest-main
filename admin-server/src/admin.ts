import type { IncomingMessage } from 'node:http'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AdminAuth } from './http.ts'

export type AdminAuthResult = AdminAuth | { ok: false; status: number; error: string }

/**
 * Admin-owned server client. The service-role key stays on this server; the
 * browser sends only the signed-in user's Supabase access token as a Bearer
 * token. No key is ever returned to the admin UI.
 */
export function createServiceClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL
    || process.env.VITE_SUPABASE_URL
    || process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function requireAdmin(request: IncomingMessage): Promise<AdminAuthResult> {
  const client = createServiceClient()
  if (!client) {
    return { ok: false, status: 503, error: 'Admin engine database is not configured' }
  }

  const header = request.headers.authorization || ''
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  if (!token) {
    return { ok: false, status: 401, error: 'Admin access token required' }
  }

  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) {
    return { ok: false, status: 401, error: 'Invalid admin session' }
  }

  const { data: roleRow, error: roleError } = await client
    .from('admin_user_roles')
    .select('role')
    .eq('user_id', data.user.id)
    .maybeSingle()

  if (roleError) {
    return { ok: false, status: 500, error: 'Could not verify admin role' }
  }

  // Existing convention: a missing row means super admin.
  const role = roleRow?.role ?? 'super_admin'
  if (role !== 'super_admin' && role !== 'admin') {
    return { ok: false, status: 403, error: 'Admin access denied' }
  }

  return {
    ok: true,
    user: { id: data.user.id, email: data.user.email ?? undefined },
    client,
  }
}
