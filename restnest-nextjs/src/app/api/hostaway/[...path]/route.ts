import { NextRequest, NextResponse } from 'next/server'

/**
 * Hostaway API Proxy Route
 * Proxies all requests to the Hostaway API to protect credentials
 * and handle CORS issues
 */

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path } = await params
    const pathString = path.join('/')
    const url = new URL(`/${pathString}`, 'https://api.hostaway.com')

    // Get authorization header from request
    const authHeader = request.headers.get('authorization')

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'Authorization': authHeader || '',
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
    })

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status })
    }

    return NextResponse.json(data)

  } catch (error: any) {
    console.error('Hostaway API error:', error)
    return NextResponse.json(
      { error: 'Internal server error', message: error.message },
      { status: 500 }
    )
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path } = await params
    const pathString = path.join('/')
    const url = new URL(`/${pathString}`, 'https://api.hostaway.com')

    // Get authorization header from request
    const authHeader = request.headers.get('authorization')

    const body = await request.json()

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Authorization': authHeader || '',
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
      body: JSON.stringify(body),
    })

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status })
    }

    return NextResponse.json(data)

  } catch (error: any) {
    console.error('Hostaway API error:', error)
    return NextResponse.json(
      { error: 'Internal server error', message: error.message },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path } = await params
    const pathString = path.join('/')
    const url = new URL(`/${pathString}`, 'https://api.hostaway.com')

    // Get authorization header from request
    const authHeader = request.headers.get('authorization')

    const body = await request.json()

    const response = await fetch(url.toString(), {
      method: 'PUT',
      headers: {
        'Authorization': authHeader || '',
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
      body: JSON.stringify(body),
    })

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(data, { status: response.status })
    }

    return NextResponse.json(data)

  } catch (error: any) {
    console.error('Hostaway API error:', error)
    return NextResponse.json(
      { error: 'Internal server error', message: error.message },
      { status: 500 }
    )
  }
}
