import { NextResponse } from 'next/server'

export async function POST() {
  try {
    const clientId =
      process.env.HOSTAWAY_CLIENT_ID || process.env.NEXT_PUBLIC_HOSTAWAY_CLIENT_ID
    const clientSecret =
      process.env.HOSTAWAY_CLIENT_SECRET || process.env.NEXT_PUBLIC_HOSTAWAY_CLIENT_SECRET

    if (!clientId || !clientSecret) {
      return NextResponse.json(
        { error: 'Hostaway credentials are not configured' },
        { status: 500 }
      )
    }

    const response = await fetch('https://api.hostaway.com/v1/accessTokens', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cache-Control': 'no-cache',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
        scope: 'general',
      }),
    })

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status })
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error('Hostaway auth error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
