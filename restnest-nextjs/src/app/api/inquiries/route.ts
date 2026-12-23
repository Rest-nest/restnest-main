import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { apiPost, workerOrigin } from '@/lib/restnest-api'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    if (!body.name || !body.email || !body.type) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    if (body.type === 'booking' && !body.property_id) {
      return NextResponse.json(
        { error: 'Missing property_id for booking inquiry' },
        { status: 400 }
      )
    }

    const inquiryPayload = {
      type: body.type,
      name: body.name,
      email: body.email,
      phone: body.phone || null,
      subject: body.subject || null,
      message: body.message || null,
      property_id: body.property_id || null,
      check_in_date: body.check_in_date || null,
      check_out_date: body.check_out_date || null,
      guests: body.guests || null,
      status: body.status || 'new',
    }

    if (!workerOrigin) {
      const { data, error } = await createServerClient().from('inquiries').insert(inquiryPayload).select('id').single()
      if (error) return NextResponse.json({ error: 'Failed to save inquiry' }, { status: 500 })
      return NextResponse.json({ success: true, inquiryId: data.id })
    }
    const data = await apiPost<{ success?: boolean; inquiryId?: string }>('/api/inquiries', inquiryPayload)
    if (!data.inquiryId) {
      return NextResponse.json({ error: 'Failed to save inquiry' }, { status: 500 })
    }
    return NextResponse.json({ success: true, inquiryId: data.inquiryId })
  } catch (error) {
    console.error('Error submitting inquiry:', error)
    return NextResponse.json(
      {
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    )
  }
}
