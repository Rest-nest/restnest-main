import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const logoFilename = 'restnest-email-logo.png'
const guestAppUrl = 'https://restnest.ca/guest'
let logoBytes: Promise<Buffer> | undefined
const emailLogo = () => logoBytes ??= readFile(path.join(process.cwd(), 'public/assets', logoFilename))
  .catch(error => { logoBytes = undefined; throw error })

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}

type GuestEmail = { subject: string; text: string; html: string }

function guestEmail(subject: string, preview: string, content: string, text: string): GuestEmail {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#f7f6f3;color:#273039;font-family:Arial,Helvetica,sans-serif;">
<div style="display:none!important;visibility:hidden;opacity:0;height:0;width:0;overflow:hidden;color:transparent;">${preview}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f7f6f3;"><tr><td align="center" style="padding:32px 16px 40px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;">
<tr><td style="padding:0 0 22px;text-align:center;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td width="49" style="width:49px;vertical-align:middle;"><img src="cid:restnest-email-logo.png" alt="" width="49" height="49" style="display:block;width:49px;height:49px;border:0;"></td><td style="padding-left:11px;vertical-align:middle;color:#273039;font-family:Georgia,serif;font-size:23px;letter-spacing:.02em;">RestNest</td></tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid #e7e2da;border-top:3px solid #a88f6c;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td style="padding:42px 44px 36px;">
<p style="margin:0 0 13px;color:#927959;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">Private guest access</p>
${content}
</td></tr></table></td></tr>
<tr><td align="center" style="padding:22px 12px 0;color:#7a8086;font-size:12px;line-height:1.6;">RestNest Hospitality<br>Thoughtful stays, from arrival to departure.</td></tr>
</table></td></tr></table></body></html>`
  return { subject, text, html }
}

export function guestCodeEmail(code: string): GuestEmail {
  const safeCode = escapeHtml(code)
  const text = `Your RestNest verification code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`
  const content = `
<h1 style="margin:0 0 16px;color:#273039;font-family:Georgia,'Times New Roman',serif;font-size:38px;line-height:1.13;font-weight:400;">Your stay, one step away.</h1>
<p style="margin:0;color:#59636c;font-size:15px;line-height:1.7;">Use the code below to securely sign in to your RestNest guest portal.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:28px 0 23px;"><tr><td align="center" style="padding:22px 12px;background:#f7f5f1;border:1px solid #e7e2da;">
<span style="display:block;margin-bottom:9px;color:#806a4d;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">Verification code</span>
<strong style="display:block;color:#273039;font-family:Arial,Helvetica,sans-serif;font-size:34px;line-height:1.2;letter-spacing:8px;font-weight:600;">${safeCode}</strong>
</td></tr></table>
<p style="margin:0;color:#59636c;font-size:14px;line-height:1.65;">This code expires in <strong style="color:#273039;">10 minutes</strong>. Enter it on the RestNest page where you requested it.</p>
<div style="height:1px;background:#e7e2da;margin:27px 0 20px;"></div>
<p style="margin:0;color:#69737d;font-size:12px;line-height:1.6;">Didn't request this code? You can safely ignore this email. Never share your code with anyone, including RestNest staff.</p>`
  return guestEmail('Your RestNest verification code', 'Your private RestNest sign-in code expires in 10 minutes.', content, text)
}

export function guestInvitationEmail(name: string, reservationNumber: string, url = guestAppUrl): GuestEmail {
  const text = `Hi ${name}, your RestNest guest app is ready. Open the link below and enter your booking email and reservation number ${reservationNumber} to view your stay and arrival details.\n\nOpen your guest app: ${url}`
  const content = `
<h1 style="margin:0 0 16px;color:#273039;font-family:Georgia,'Times New Roman',serif;font-size:38px;line-height:1.13;font-weight:400;">Your stay, one step away.</h1>
<p style="margin:0;color:#59636c;font-size:15px;line-height:1.7;">Hi ${escapeHtml(name)}, your RestNest guest app is ready. Open the link below and enter your booking email and reservation number <strong style="color:#273039;">${escapeHtml(reservationNumber)}</strong> to view your stay and arrival details.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 23px;"><tr><td align="center" bgcolor="#806a4d" style="background:#806a4d;border-radius:4px;">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 24px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;">Open your guest app</a>
</td></tr></table>`
  return guestEmail('Your RestNest guest app is ready', 'Open your RestNest guest app to view your stay and arrival details.', content, text)
}

export function guestInvitationsEnabled() {
  return process.env.GUEST_PORTAL_EMAIL_PROVIDER === 'resend'
    && Boolean(process.env.RESEND_API_KEY && process.env.GUEST_PORTAL_FROM_EMAIL)
}

export async function sendGuestInvitation(to: string, name: string, reservationNumber: string): Promise<void> {
  await sendResendEmail(to, guestInvitationEmail(name, reservationNumber), `guest-invitation/${reservationNumber}`)
}

export async function sendManualGuestInvitation(to: string, reservationNumber: string, url: string, key: string) {
  await sendResendEmail(to, guestInvitationEmail('there', reservationNumber, url), key)
}

export async function sendInquiryEmail(to: string, number: string, url: string, key: string, confirmed = false) {
  const subject = confirmed ? 'Your RestNest booking is confirmed' : 'Review your RestNest booking offer'
  const instructions = confirmed
    ? 'Open the guest app to view your confirmed stay and payment information.'
    : 'Open the guest app and enter your booking email and reservation number. You can set up your account and review your offer before deciding when to finalize.'
  const action = confirmed ? 'Open your guest app' : 'Review your booking offer'
  const text = `${subject}\n\nReservation number: ${number}\n${instructions}\n\n${url}`
  const content = `
<h1 style="margin:0 0 16px;color:#273039;font-family:Georgia,serif;font-size:32px;font-weight:400;">${subject}</h1>
<p style="color:#59636c;font-size:15px;line-height:1.7;">${instructions}</p>
<p style="margin:20px 0;font-size:16px;">Reservation number <strong>${escapeHtml(number)}</strong></p>
<a style="display:inline-block;padding:14px 24px;background:#806a4d;color:white;text-decoration:none;font-weight:700;" href="${escapeHtml(url)}">${action}</a>`
  await sendResendEmail(to, guestEmail(subject, instructions, content, text), key)
}

async function sendResendEmail(to: string, message: GuestEmail, idempotencyKey?: string): Promise<void> {
  const key = process.env.RESEND_API_KEY
  const sender = process.env.GUEST_PORTAL_FROM_EMAIL
  if (!key || !sender) throw new Error('Guest portal email delivery is not configured')
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: sender,
      to: [to],
      ...message,
      attachments: [{ filename: logoFilename, content: (await emailLogo()).toString('base64'), content_id: logoFilename }],
    }),
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Guest portal email delivery failed')
}

export async function sendGuestCode(to: string, code: string): Promise<void> {
  const provider = process.env.GUEST_PORTAL_EMAIL_PROVIDER ?? 'mailgun'
  const message = guestCodeEmail(code)
  if (provider === 'resend') return sendResendEmail(to, message)
  if (provider !== 'mailgun') throw new Error('Guest portal email provider is not supported')
  const apiKey = process.env.MAILGUN_API_KEY
  const domain = process.env.MAILGUN_DOMAIN
  const from = process.env.GUEST_PORTAL_FROM_EMAIL
  if (!apiKey || !domain || !from) throw new Error('Guest portal email delivery is not configured')

  const region = process.env.MAILGUN_REGION === 'EU' ? 'api.eu.mailgun.net' : 'api.mailgun.net'
  const body = new FormData()
  body.set('from', from)
  body.set('to', to)
  body.set('subject', message.subject)
  body.set('text', message.text)
  body.set('html', message.html)
  body.append('inline', new Blob([new Uint8Array(await emailLogo())], { type: 'image/png' }), logoFilename)
  const response = await fetch(`https://${region}/v3/${encodeURIComponent(domain)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`api:${apiKey}`).toString('base64')}`,
    },
    body,
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Verification email delivery failed')
}
