import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const { to, firstName } = await request.json()

    // Validate required fields
    if (!to || !firstName) {
      return NextResponse.json(
        { error: 'Missing required fields: to, firstName' },
        { status: 400 }
      )
    }

    // Get Twilio credentials from environment variables
    const accountSid = process.env.TWILIO_ACCOUNT_SID
    const authToken = process.env.TWILIO_AUTH_TOKEN
    const twilioPhone = process.env.TWILIO_PHONE_NUMBER

    // Check if Twilio is configured
    if (!accountSid || !authToken || !twilioPhone) {
      console.error('Twilio credentials not configured')
      return NextResponse.json(
        { error: 'SMS service not configured' },
        { status: 500 }
      )
    }

    // Format phone number
    let formattedPhone = to.replace(/\D/g, '')
    if (formattedPhone.length === 10) {
      formattedPhone = '1' + formattedPhone
    }
    if (!formattedPhone.startsWith('+')) {
      formattedPhone = '+' + formattedPhone
    }

    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64')

    // Message 1: Opt-out compliance
    const message1 = 'This is a conversation sent by RestNest. Reply STOP at any time to unsubscribe.'

    // Message 2: Personalized response
    const message2 = `Hi ${firstName}, this is Shervin from RestNest. Thanks for reaching out to RestNest Hospitality! We've received your inquiry and someone from our team will be in touch soon. If it's urgent, feel free to call reception at 778-858-4942`

    // Send first message
    const response1 = await fetch(twilioUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: formattedPhone,
        From: twilioPhone,
        Body: message1,
      }),
    })

    if (!response1.ok) {
      const error = await response1.json()
      console.error('Twilio error (message 1):', error)
      return NextResponse.json(
        { error: 'Failed to send SMS', details: error },
        { status: response1.status }
      )
    }

    // Small delay between messages
    await new Promise(resolve => setTimeout(resolve, 500))

    // Send second message
    const response2 = await fetch(twilioUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: formattedPhone,
        From: twilioPhone,
        Body: message2,
      }),
    })

    if (!response2.ok) {
      const error = await response2.json()
      console.error('Twilio error (message 2):', error)
      return NextResponse.json(
        { error: 'Failed to send second SMS', details: error },
        { status: response2.status }
      )
    }

    const result = await response2.json()

    return NextResponse.json({ success: true, sid: result.sid })

  } catch (error: any) {
    console.error('SMS send error:', error)
    return NextResponse.json(
      { error: 'Internal server error', message: error.message },
      { status: 500 }
    )
  }
}
