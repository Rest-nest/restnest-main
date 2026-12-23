import test from 'node:test'
import assert from 'node:assert/strict'
import {
  INLINE_MEDIA_TYPES,
  MEDIA_DOCUMENT_CSP,
  SCRIPT_CAPABLE_EXTENSIONS,
  SCRIPT_CAPABLE_TYPES,
  extensionOf,
  mediaCorsHeaders,
  mediaResponseMeta,
  safeFilename,
  typeForExtension,
  uploadMediaType,
} from '../src/media-type.mjs'

const IMG = 'uploads/owner-documents/7c1f8a2b-1769719917133-8.jpg'

test('a real photo keeps rendering exactly as it does today', () => {
  const meta = mediaResponseMeta({ declaredType: 'image/jpeg', key: IMG })
  assert.equal(meta.contentType, 'image/jpeg')
  assert.equal(meta.disposition, null)
  assert.equal(meta.csp, MEDIA_DOCUMENT_CSP)
})

test('the attacker case: html declared on an image-named key is never a document', () => {
  const meta = mediaResponseMeta({ declaredType: 'text/html', key: IMG })
  assert.equal(meta.contentType, 'application/octet-stream')
  assert.match(meta.disposition, /^attachment; filename="7c1f8a2b-1769719917133-8\.jpg"$/)
})

test('an .html key with html metadata is refused the same way', () => {
  const meta = mediaResponseMeta({ declaredType: 'text/html', key: 'uploads/page.html' })
  assert.equal(meta.contentType, 'application/octet-stream')
  assert.match(meta.disposition, /^attachment/)
})

test('charset parameters and casing do not smuggle a type past the allowlist', () => {
  for (const declared of ['text/html; charset=utf-8', 'TEXT/HTML', '  text/html  ', 'image/svg+xml;charset=utf-8']) {
    assert.equal(mediaResponseMeta({ declaredType: declared, key: IMG }).contentType, 'application/octet-stream', declared)
  }
  assert.equal(mediaResponseMeta({ declaredType: 'IMAGE/JPEG', key: IMG }).contentType, 'image/jpeg')
})

test('svg is not inline, whatever the key says', () => {
  assert.equal(mediaResponseMeta({ declaredType: 'image/svg+xml', key: 'uploads/logo.svg' }).contentType, 'application/octet-stream')
  // even when the extension is silent about it
  assert.equal(mediaResponseMeta({ declaredType: 'image/svg+xml', key: IMG }).contentType, 'application/octet-stream')
})

test('backfilled objects with useless metadata still render', () => {
  // The Supabase→R2 backfill wrote `… || 'application/octet-stream'`, so a real
  // photo can arrive with metadata that says nothing. Treating that as a type
  // rather than as unknown would turn the whole gallery into downloads.
  for (const declared of ['application/octet-stream', 'binary/octet-stream', '', undefined, null]) {
    assert.equal(mediaResponseMeta({ declaredType: declared, key: 'media/a/b.webp' }).contentType, 'image/webp', String(declared))
  }
})

test('unknown or absent extension means download, not guess', () => {
  assert.equal(mediaResponseMeta({ declaredType: '', key: 'uploads/no-suffix' }).contentType, 'application/octet-stream')
  assert.equal(mediaResponseMeta({ declaredType: '', key: 'uploads/archive.zip' }).contentType, 'application/octet-stream')
  assert.equal(mediaResponseMeta({ declaredType: 'text/plain', key: 'uploads/notes.txt' }).contentType, 'application/octet-stream')
})

test('pdf renders inline; a pdf named like something else does not', () => {
  assert.equal(mediaResponseMeta({ declaredType: 'application/pdf', key: 'uploads/owner-documents/lease.pdf' }).contentType, 'application/pdf')
  assert.equal(mediaResponseMeta({ declaredType: '', key: 'uploads/lease.pdf' }).contentType, 'application/pdf')
  // Declared image/png on a .pdf key: both authorities are inline-safe, so the
  // declared one wins. Mismatch costs nothing here; only a script-capable claim is
  // overruled, and that is the case the two controls above cover.
  assert.equal(mediaResponseMeta({ declaredType: 'image/png', key: 'uploads/lease.pdf' }).contentType, 'image/png')
  assert.equal(mediaResponseMeta({ declaredType: 'image/png', key: 'uploads/lease.pdf' }).disposition, null)
})

test('the sandbox header is everywhere except the format whose viewer it disables', () => {
  // `sandbox` sets the spec's sandboxed-plugins flag, and the built-in PDF viewer
  // is a plugin: sending it on an inline PDF costs the owner-document flow.
  assert.equal(mediaResponseMeta({ declaredType: 'application/pdf', key: 'uploads/lease.pdf' }).csp, null)
  assert.equal(mediaResponseMeta({ declaredType: '', key: 'uploads/lease.pdf' }).csp, null)
  assert.match(MEDIA_DOCUMENT_CSP, /sandbox/)
  for (const input of [
    { declaredType: 'image/jpeg', key: IMG },
    { declaredType: 'text/html', key: 'uploads/page.html' },
    { declaredType: 'image/svg+xml', key: 'uploads/logo.svg' },
    { declaredType: '', key: 'uploads/archive.zip' },
  ]) {
    assert.equal(mediaResponseMeta(input).csp, MEDIA_DOCUMENT_CSP, input.key)
  }
})

test('no inline type is ever a script-capable one', () => {
  // The invariant that survives the next person editing either list.
  for (const type of INLINE_MEDIA_TYPES) assert.equal(SCRIPT_CAPABLE_TYPES.has(type), false, type)
  assert.equal(INLINE_MEDIA_TYPES.has('text/html'), false)
  assert.equal(INLINE_MEDIA_TYPES.has('image/svg+xml'), false)
})

test('extensionOf and typeForExtension handle the shapes keys actually have', () => {
  assert.equal(extensionOf(IMG), 'jpg')
  assert.equal(extensionOf('a/b/c.TAR.GZ'), 'gz')
  assert.equal(extensionOf('uploads/.hidden'), '') // a leading dot is not an extension
  assert.equal(extensionOf('uploads/trailing.'), '')
  assert.equal(extensionOf(''), '')
  assert.equal(extensionOf(undefined), '')
  assert.equal(typeForExtension('x.JPEG'), 'image/jpeg')
  assert.equal(typeForExtension('x.bin'), '')
})

test('safeFilename cannot break out of the quoted string or add a header', () => {
  assert.equal(safeFilename('a/b/"evil".jpg'), '_evil_.jpg')
  for (const raw of ['x\r\nSet-Cookie: a=b.jpg', 'a"; x=1\r\nY: Z.txt', 'ok\n.jpg']) {
    const out = safeFilename(raw)
    assert.equal(/[\r\n"]/.test(out), false, raw)
    assert.equal(out.slice(-4), raw.slice(-4), raw) // the suffix survives, so the download still has a name
  }
  assert.equal(safeFilename(''), 'download')
  assert.match(safeFilename('uploads/日本語パス.pdf'), /^[._-]+\.pdf$/)
  assert.equal(safeFilename(`uploads/${'k'.repeat(200)}.jpg`).length, 80)
})

test('uploads refuse the shapes that would come back as documents', () => {
  assert.equal(uploadMediaType({ declaredType: 'text/html', key: IMG }).ok, false)
  assert.equal(uploadMediaType({ declaredType: 'image/png', key: 'uploads/logo.svg' }).ok, false)
  assert.equal(uploadMediaType({ declaredType: 'image/jpeg', key: 'uploads/x.html' }).ok, false)
  assert.equal(uploadMediaType({ declaredType: 'text/javascript', key: 'uploads/app.js' }).error, 'unsafe_type')
  assert.equal(uploadMediaType({ declaredType: 'image/svg+xml', key: 'uploads/x.png' }).error, 'unsafe_type')
  for (const type of SCRIPT_CAPABLE_TYPES) assert.equal(uploadMediaType({ declaredType: type, key: IMG }).ok, false, type)
  for (const ext of SCRIPT_CAPABLE_EXTENSIONS) assert.equal(uploadMediaType({ declaredType: '', key: `uploads/x.${ext}` }).ok, false, ext)
})

test('an accepted upload stores the type the read path will emit', () => {
  const cases = [
    [{ declaredType: 'image/jpeg', key: IMG }, 'image/jpeg'],
    [{ declaredType: 'IMAGE/JPEG; charset=binary', key: IMG }, 'image/jpeg'],
    [{ declaredType: 'application/octet-stream', key: 'media/a/b.avif' }, 'image/avif'],
    [{ declaredType: 'application/pdf', key: 'uploads/lease.pdf' }, 'application/pdf'],
    [{ declaredType: '', key: 'uploads/contract.docx' }, 'application/octet-stream'],
    [{ declaredType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', key: 'uploads/contract.docx' }, 'application/octet-stream'],
  ]
  for (const [input, expected] of cases) {
    const result = uploadMediaType(input)
    assert.equal(result.ok, true, JSON.stringify(input))
    assert.equal(result.contentType, expected, input.key + ' ' + input.declaredType)
    // The stored metadata and the served headers must agree, or media_objects.content_type
    // is a claim about intent again rather than a claim about behaviour.
    const read = mediaResponseMeta(input)
    assert.equal(read.contentType, result.contentType, input.key)
    assert.equal(read.disposition, result.disposition, input.key)
  }
})

test('nothing declared and nothing to go on still yields a safe answer', () => {
  const result = uploadMediaType({})
  assert.equal(result.ok, true)
  assert.equal(result.contentType, 'application/octet-stream')
})

// The rule this file exists to replace, kept as an executable record. Pre-fix,
// `handleMediaObject` sent `object.httpMetadata?.contentType || mediaContentType(key)`:
// the uploader's declared type won outright, and only when the metadata was empty did
// a key's extension decide — and that map listed `svg`. Two independent paths to a
// script on the media origin, so two controls. If the new rule ever grows back a
// blocklist, this is the tripwire.
const LEGACY_EXTENSION_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
}

function servedBeforeFix({ declaredType, key }) {
  const extension = String(key ?? '').split('.').pop()?.toLowerCase() ?? ''
  return String(declaredType ?? '').trim() || LEGACY_EXTENSION_TYPES[extension] || 'application/octet-stream'
}

test('the pre-fix rule reflected the uploaded type; the new rule does not', () => {
  assert.equal(servedBeforeFix({ declaredType: 'text/html', key: IMG }), 'text/html')
  assert.equal(servedBeforeFix({ declaredType: 'image/svg+xml', key: IMG }), 'image/svg+xml')
  for (const declared of ['text/html', 'application/xhtml+xml', 'image/svg+xml', 'text/javascript']) {
    const before = servedBeforeFix({ declaredType: declared, key: IMG })
    const after = mediaResponseMeta({ declaredType: declared, key: IMG })
    assert.equal(before, declared, declared)
    assert.equal(after.contentType, 'application/octet-stream', declared)
    assert.match(after.disposition ?? '', /^attachment/, declared)
  }
})

test('the pre-fix extension map made any .svg key a document; svg is inline nowhere now', () => {
  const key = 'uploads/branding/logo.svg'
  assert.equal(servedBeforeFix({ declaredType: '', key }), 'image/svg+xml')
  const after = mediaResponseMeta({ declaredType: '', key })
  assert.equal(after.contentType, 'application/octet-stream')
  assert.match(after.disposition ?? '', /^attachment/)
  assert.equal(INLINE_MEDIA_TYPES.has('image/svg+xml'), false)
})

// ── RN-S5, the cross-origin half ──────────────────────────────────────────────
//
// `handleMediaObject` used to hard-code `Access-Control-Allow-Origin: *`, which made
// every object in the bucket readable — scriptably, into a blob, and cached for a
// year — by any page holding a key. That set includes the PDFs the admin uploads
// under `uploads/accounting-invoices/`. The allowlist below is `ALLOWED_ORIGINS` in
// worker/wrangler.toml copied by hand, because these origins are now a dependency of
// a working admin flow rather than an idle configuration value.
const ALLOWED = [
  'http://localhost:5173',
  'http://localhost:4173',
  'https://restnestnew.clubemkt.digital',
  'https://staging.restnest.ca',
]

test('media is readable cross-origin only from an origin we ship', () => {
  for (const origin of ALLOWED) {
    assert.equal(mediaCorsHeaders({ origin, allowedOrigins: ALLOWED })['Access-Control-Allow-Origin'], origin, origin)
  }
  // `restnest.ca` is the production host: not listed, not echoed. A near-miss suffix
  // is the shape an attacker would actually register.
  for (const origin of ['https://restnest.ca', 'https://attacker.example', 'null', 'https://staging.restnest.ca.evil.example']) {
    assert.equal(mediaCorsHeaders({ origin, allowedOrigins: ALLOWED })['Access-Control-Allow-Origin'], undefined, origin)
  }
})

test('the one real cross-origin read keeps its header', () => {
  // src/components/admin/accounting/InvoicesTab.tsx:177 fetch()es a /media/…pdf it
  // uploaded so it can copy the bytes into Google Drive. That is a CORS-mode GET from
  // the admin SPA's own origin, and it is the only scriptable media read in the three
  // deployed apps — which is why the answer is an echo here rather than no header.
  const headers = mediaCorsHeaders({ origin: 'https://staging.restnest.ca', allowedOrigins: ALLOWED })
  assert.equal(headers['Access-Control-Allow-Origin'], 'https://staging.restnest.ca')
})

test('no media CORS answer is ever the wildcard, ever credentialed, ever unvaried', () => {
  const cases = [
    { origin: 'https://staging.restnest.ca', allowedOrigins: ALLOWED },
    { origin: 'https://attacker.example', allowedOrigins: ALLOWED },
    { origin: '', allowedOrigins: ALLOWED },
    { origin: undefined, allowedOrigins: ALLOWED },
    { origin: '  https://staging.restnest.ca  ', allowedOrigins: ALLOWED },
    { origin: '*', allowedOrigins: ['*'] },
    { origin: 'https://staging.restnest.ca', allowedOrigins: [] },
    { origin: 'https://staging.restnest.ca', allowedOrigins: undefined },
    { origin: 'https://staging.restnest.ca', allowedOrigins: new Set(ALLOWED) },
  ]
  for (const input of cases) {
    const headers = mediaCorsHeaders(input)
    // A wildcard cannot come back through configuration, and this origin must not
    // become a credentialed one (RN-S13/RN-S19): media carries no session.
    assert.equal(Object.values(headers).includes('*'), false, JSON.stringify(input))
    assert.equal('Access-Control-Allow-Credentials' in headers, false, JSON.stringify(input))
    // The response now depends on the request's Origin, so every answer says so.
    assert.equal(headers.Vary, 'Origin', JSON.stringify(input))
  }
})

test('an empty allowlist fails closed, and a Set is as good as an array', () => {
  // If ALLOWED_ORIGINS ever goes missing, the Drive sync breaks and nothing else
  // changes. The gallery is subresources, which CORS does not gate.
  assert.equal(mediaCorsHeaders({ origin: ALLOWED[3], allowedOrigins: [] })['Access-Control-Allow-Origin'], undefined)
  assert.equal(mediaCorsHeaders({ origin: ALLOWED[3], allowedOrigins: undefined })['Access-Control-Allow-Origin'], undefined)
  assert.equal(mediaCorsHeaders({ origin: ALLOWED[3], allowedOrigins: new Set(ALLOWED) })['Access-Control-Allow-Origin'], ALLOWED[3])
})

test('the pre-fix handler answered * to everyone, including for an invoice PDF', () => {
  const before = { 'Access-Control-Allow-Origin': '*' }
  assert.equal(before['Access-Control-Allow-Origin'], '*')
  for (const origin of ALLOWED.concat(['https://anyone.example', 'null'])) {
    const after = mediaCorsHeaders({ origin, allowedOrigins: ALLOWED })
    assert.notEqual(after['Access-Control-Allow-Origin'], '*', origin)
    assert.ok(after['Access-Control-Allow-Origin'] === undefined || ALLOWED.includes(after['Access-Control-Allow-Origin']), origin)
  }
})
