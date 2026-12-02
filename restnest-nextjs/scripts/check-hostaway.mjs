import { checkPaymentEvidence } from './hostaway-payment-evidence.mjs'

const id = process.env.HOSTAWAY_CLIENT_ID
const secret = process.env.HOSTAWAY_CLIENT_SECRET
const listingId = process.argv[2]
const reservationIds = process.argv.slice(3)
const apiOrigin = 'https://api.hostaway.com/v1'

if ([listingId, ...reservationIds].some(value => value !== undefined && !/^[1-9]\d{0,11}$/.test(value))) {
  console.error('Pass a numeric Hostaway listing ID, optionally followed by existing reservation IDs.')
  process.exitCode = 1
} else if (!id || !secret) {
  console.error('Hostaway credentials are missing from the environment.')
  process.exitCode = 1
} else {
  try {
    const request = (path, options = {}) => fetch(`${apiOrigin}/${path}`, { ...options, signal: AbortSignal.timeout(15000) })
    const auth = await request('accessTokens', {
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

      const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' }
      const reservations = await request('reservations?limit=1', { headers })
      await reservations.body?.cancel()
      if (!reservations.ok) {
        console.error(`Reservation read failed (HTTP ${reservations.status}).`)
        process.exitCode = 1
      } else {
        console.log('Read-only reservation lookup: OK')
      }

      if (listingId) {
        const [keyResponse, rulesResponse] = await Promise.all([
          request(`stripe/publishableKey/${listingId}`, { headers }),
          request('guestPayments/autoPayment', { headers }),
        ])

        const key = keyResponse.ok ? (await keyResponse.json()).result?.stripePublishableApiKey : null
        const mode = typeof key === 'string' && key.startsWith('pk_live_') ? 'live'
          : typeof key === 'string' && key.startsWith('pk_test_') ? 'test' : 'unavailable'
        console.log(`Hostaway Stripe connection for listing ${listingId}: ${mode} (HTTP ${keyResponse.status})`)
        if (mode === 'unavailable') process.exitCode = 1

        const rules = rulesResponse.ok ? (await rulesResponse.json()).result : null
        if (!Array.isArray(rules)) {
          console.error(`Auto-payment rules unavailable (HTTP ${rulesResponse.status}).`)
          process.exitCode = 1
        } else {
          const groups = new Map()
          for (const rule of rules) {
            if (!rule.guestAutoInvoiceId || rule.paymentMethod !== 'credit_card_online') continue
            const group = groups.get(rule.guestAutoInvoiceId) ?? []
            group.push(rule)
            groups.set(rule.guestAutoInvoiceId, group)
          }
          const matching = [...groups.values()].filter(group =>
            group.some(rule => rule.triggerEvent === 'reservation' && rule.triggerTimeDelta === 0
              && rule.percentageFee === 50 && rule.isRestOfPay === 0)
            && group.some(rule => rule.triggerEvent === 'arrival' && rule.triggerTimeDelta === -1080
              && rule.isRestOfPay === 1),
          )
          console.log(`Auto-payment policies with 50% at booking and remainder 45 days before arrival: ${matching.length}`)
          if (!matching.length) process.exitCode = 1
        }

        console.log('Listing and channel assignment, payment collection and reconciliation require separate verification.')

        for (const [index, reservationId] of reservationIds.entries()) {
          const [booking, timeline] = await Promise.all([
            request(`reservations/${reservationId}?includePayments=1`, { headers }),
            request(`guestPayments/charges?reservationId=${reservationId}&limit=100`, { headers }),
          ])
          const reservation = booking.ok ? (await booking.json()).result : null
          const charges = timeline.ok ? (await timeline.json()).result : null
          const evidence = checkPaymentEvidence(reservation, charges, listingId)
          console.log(`Reservation sample ${index + 1}: ${evidence.result}. ${evidence.reason}`)
          if (evidence.result !== 'match') process.exitCode = 1
        }
      }
    }
  } catch {
    console.error('Could not reach Hostaway. Check your network connection and try again.')
    process.exitCode = 1
  }
}
