import 'server-only'

export async function sendGuestCode(to: string, code: string): Promise<void> {
  const apiKey = process.env.MAILGUN_API_KEY
  const domain = process.env.MAILGUN_DOMAIN
  const from = process.env.GUEST_PORTAL_FROM_EMAIL
  if (!apiKey || !domain || !from) throw new Error('Guest portal email delivery is not configured')

  const region = process.env.MAILGUN_REGION === 'EU' ? 'api.eu.mailgun.net' : 'api.mailgun.net'
  const body = new FormData()
  body.set('from', from)
  body.set('to', to)
  body.set('subject', 'Your RestNest verification code')
  body.set('text', `Your RestNest verification code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`)
  const response = await fetch(`https://${region}/v3/${encodeURIComponent(domain)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`api:${apiKey}`).toString('base64')}`,
    },
    body,
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Verification email delivery failed')
}
