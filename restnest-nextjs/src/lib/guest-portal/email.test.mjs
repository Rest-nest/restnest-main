import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

const source = (await readFile(new URL('./email.ts', import.meta.url), 'utf8')).replace("import 'server-only'", '')
const { sendGuestCode, guestCodeEmail, guestInvitationEmail, sendGuestInvitation } = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`)

test('email template keeps the code readable and escapes HTML', () => {
  const message = guestCodeEmail('12<456')
  assert.match(message.text, /12<456/)
  assert.match(message.html, /12&lt;456/)
  assert.doesNotMatch(message.html, /12<456/)
  assert.match(message.html, /10 minutes/)
  assert.match(message.html, /Never share your code/)
  assert.match(message.html, /RestNest Hospitality/)
})

test('booking invitation reuses the OTP layout and includes the live portal and actual reservation number', () => {
  const message = guestInvitationEmail('Alex & Co', '12345678')
  assert.equal(message.subject, 'Your RestNest guest app is ready')
  assert.match(message.text, /Hi Alex & Co.*booking email and reservation number 12345678/)
  assert.match(message.html, /Hi Alex &amp; Co/)
  assert.match(message.html, /<strong[^>]*>12345678<\/strong>/)
  assert.match(message.html, /href="https:\/\/restnest\.ca\/guest"/)
  assert.match(message.html, /cid:restnest-email-logo.png/)
  assert.match(message.html, /RestNest Hospitality/)
  assert.doesNotMatch(message.html, /Verification code|RN-2604|chatgpt\.site/)
})

test('Resend sends only the requested verification email and handles failures', async () => {
  const originalFetch = globalThis.fetch
  const names = ['GUEST_PORTAL_EMAIL_PROVIDER', 'RESEND_API_KEY', 'GUEST_PORTAL_FROM_EMAIL']
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]))
  try {
    process.env.GUEST_PORTAL_EMAIL_PROVIDER = 'resend'
    process.env.RESEND_API_KEY = 'test-only'
    process.env.GUEST_PORTAL_FROM_EMAIL = 'RestNest <access@example.test>'
    let sent = 0
    globalThis.fetch = async (url, options) => {
      sent++
      assert.equal(url, 'https://api.resend.com/emails')
      assert.equal(options.headers.Authorization, 'Bearer test-only')
      const payload = JSON.parse(options.body)
      assert.deepEqual(payload.to, ['guest@example.test'])
      assert.ok(payload.text.includes('123456'))
      assert.ok(payload.html.includes('123456'))
      assert.ok(payload.html.includes('Private guest access'))
      assert.ok(payload.html.includes('cid:restnest-email-logo.png'))
      assert.equal(payload.attachments[0].content_id, 'restnest-email-logo.png')
      assert.equal(Buffer.from(payload.attachments[0].content, 'base64').subarray(1, 4).toString(), 'PNG')
      assert.ok(options.signal instanceof AbortSignal)
      return new Response('{}', { status: 200 })
    }
    await sendGuestCode('guest@example.test', '123456')
    assert.equal(sent, 1)
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers['Idempotency-Key'], 'guest-invitation/12345678')
      const payload = JSON.parse(options.body)
      assert.deepEqual(payload.to, ['guest@example.test'])
      assert.match(payload.html, /12345678/)
      return new Response('{}', { status: 200 })
    }
    await sendGuestInvitation('guest@example.test', 'Alexandra', '12345678')
    globalThis.fetch = async () => new Response('{}', { status: 429 })
    await assert.rejects(sendGuestCode('guest@example.test', '123456'), /delivery failed/)
    delete process.env.RESEND_API_KEY
    globalThis.fetch = async () => { throw new Error('Must not call provider without configuration') }
    await assert.rejects(sendGuestCode('guest@example.test', '123456'), /not configured/)
    process.env.GUEST_PORTAL_EMAIL_PROVIDER = 'unknown'
    await assert.rejects(sendGuestCode('guest@example.test', '123456'), /not supported/)
  } finally {
    globalThis.fetch = originalFetch
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name]
      else process.env[name] = previous[name]
    }
  }
})

test('Mailgun receives the same HTML and text versions', async () => {
  const originalFetch = globalThis.fetch
  const names = ['GUEST_PORTAL_EMAIL_PROVIDER', 'MAILGUN_API_KEY', 'MAILGUN_DOMAIN', 'MAILGUN_REGION', 'GUEST_PORTAL_FROM_EMAIL']
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]))
  try {
    process.env.GUEST_PORTAL_EMAIL_PROVIDER = 'mailgun'
    process.env.MAILGUN_API_KEY = 'test-only'
    process.env.MAILGUN_DOMAIN = 'example.test'
    process.env.MAILGUN_REGION = 'US'
    process.env.GUEST_PORTAL_FROM_EMAIL = 'RestNest <access@example.test>'
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://api.mailgun.net/v3/example.test/messages')
      assert.equal(options.body.get('to'), 'guest@example.test')
      assert.ok(options.body.get('text').includes('123456'))
      assert.ok(options.body.get('html').includes('123456'))
      const logo = options.body.get('inline')
      assert.equal(logo.name, 'restnest-email-logo.png')
      assert.equal(logo.type, 'image/png')
      assert.equal(Buffer.from(await logo.arrayBuffer()).subarray(1, 4).toString(), 'PNG')
      return new Response('{}', { status: 200 })
    }
    await sendGuestCode('guest@example.test', '123456')
  } finally {
    globalThis.fetch = originalFetch
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name]
      else process.env[name] = previous[name]
    }
  }
})
