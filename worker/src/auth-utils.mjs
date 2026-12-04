const PBKDF2_ITERATIONS = 100000
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

function textEncoder() {
  return new TextEncoder()
}

function toBase64(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function toBase64Url(bytes) {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder().encode(value))
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', textEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  )
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false
  const iterations = Number.parseInt(parts[1], 10)
  if (!Number.isFinite(iterations) || iterations < 1) return false
  const salt = fromBase64(parts[2])
  const expected = fromBase64(parts[3])
  const key = await crypto.subtle.importKey('raw', textEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    expected.length * 8,
  )
  const actual = new Uint8Array(bits)
  if (actual.length !== expected.length) return false
  let difference = 0
  for (let i = 0; i < actual.length; i += 1) difference |= actual[i] ^ expected[i]
  return difference === 0
}

export function createSessionToken() {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
}

export function sessionExpiryIso(now = new Date()) {
  return new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString()
}

export function sessionTtlSeconds() {
  return SESSION_TTL_SECONDS
}

export function parseCookies(header) {
  const cookies = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const [name, ...value] = part.trim().split('=')
    if (!name) continue
    cookies[name] = decodeURIComponent(value.join('='))
  }
  return cookies
}

export function sessionCookie(token, maxAge, policy) {
  const { secure, sameSite = 'Lax' } = policy || {}
  const attributes = [
    `restnest_session=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAge}`,
    // SameSite=Lax is the default because the deployed admin SPA is served from
    // the same host as the Worker through the nginx proxy. Only a genuinely
    // cross-origin client (cookieSitePolicy) asks for SameSite=None, and that is
    // emitted solely when the cookie is also Secure.
    `SameSite=${sameSite}`,
  ]
  if (secure) attributes.push('Secure')
  return attributes.join('; ')
}

export function clearSessionCookie(policy) {
  const { secure, sameSite = 'Lax' } = policy || {}
  const attributes = ['restnest_session=', 'HttpOnly', 'Path=/', 'Max-Age=0', `SameSite=${sameSite}`]
  if (secure) attributes.push('Secure')
  return attributes.join('; ')
}
