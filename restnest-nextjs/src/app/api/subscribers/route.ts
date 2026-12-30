import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { apiPost, workerOrigin } from '@/lib/restnest-api'

export async function POST(request: NextRequest) {
  let body: { email?: unknown; source?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const email = typeof body.email === 'string' ? body.email.trim() : ''
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: 'Invalid email' }, { status: 400 })
  }
  const source = typeof body.source === 'string' && body.source.trim() ? body.source.trim() : 'website'

  try {
    if (workerOrigin) {
      await apiPost('/api/subscribers', { email, source })
    } else {
      const { error } = await createServerClient().from('subscribers').insert({ email, source, status: 'active' })
      if (error) throw error
    }
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    console.error('Error subscribing:', error)
    return NextResponse.json({ error: 'Failed to subscribe' }, { status: 500 })
  }
}
