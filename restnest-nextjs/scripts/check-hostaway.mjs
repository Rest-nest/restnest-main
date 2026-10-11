const id = process.env.HOSTAWAY_CLIENT_ID
const secret = process.env.HOSTAWAY_CLIENT_SECRET

if (!id || !secret) {
  console.error('Hostaway credentials are missing from the environment.')
  process.exitCode = 1
} else {
  try {
    const auth = await fetch('https://api.hostaway.com/v1/accessTokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: id,
        client_secret: secret,
        scope: 'general',
      }),
    })

    if (!auth.ok) {
      console.error(`Hostaway authentication failed (HTTP ${auth.status}).`)
      process.exitCode = 1
    } else {
      const token = (await auth.json()).access_token
      if (!token) throw new Error('Hostaway did not return an access token.')
      console.log('Hostaway authentication: OK')

      const reservations = await fetch('https://api.hostaway.com/v1/reservations?limit=1', {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      })
      if (!reservations.ok) {
        console.error(`Reservation read failed (HTTP ${reservations.status}).`)
        process.exitCode = 1
      } else {
        console.log('Read-only reservation lookup: OK')
      }
    }
  } catch {
    console.error('Could not reach Hostaway. Check your network connection and try again.')
    process.exitCode = 1
  }
}
