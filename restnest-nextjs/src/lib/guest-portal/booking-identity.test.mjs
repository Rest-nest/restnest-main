import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingMatchesDirectInquiry, bookingMatchesIdentity, bookingMatchesLocalTestInquiry, guestInvitationRecipient } from './booking-identity.ts'

test('only a direct Hostaway inquiry with the matching email qualifies for an invitation', () => {
  const inquiry = { id: 42, channelId: 2000, status: 'inquiry', guestEmail: 'guest@example.com' }
  assert.equal(bookingMatchesDirectInquiry(inquiry, ' Guest@Example.com '), true)
  assert.equal(bookingMatchesDirectInquiry(inquiry, 'other@example.com'), false)
  assert.equal(bookingMatchesDirectInquiry({ ...inquiry, guestEmail: '' }, ''), false)
  assert.equal(bookingMatchesDirectInquiry({ ...inquiry, channelId: 2002 }, inquiry.guestEmail), false)
  assert.equal(bookingMatchesDirectInquiry({ ...inquiry, status: 'cancelled' }, inquiry.guestEmail), false)
})

const booking = { id: 42, reservationId: 'RN-2604', confirmationCode: 'ABC123', guestEmail: 'Guest@example.com', status: 'new' }

test('staff invitations target the current Hostaway email for the requested eligible reservation', () => {
  for (const status of ['new', 'modified', 'confirmed']) {
    const stay = { ...booking, status }
    assert.deepEqual(guestInvitationRecipient(stay, '42'), { email: 'guest@example.com', kind: 'stay' })
    assert.equal(bookingMatchesIdentity(stay, 'guest@example.com', '42'), true)
  }
  for (const status of ['cancelled', 'pending', 'ownerStay', 'expired']) {
    assert.equal(guestInvitationRecipient({ ...booking, status }, '42'), null)
  }
  const inquiry = { ...booking, status: 'inquiry', channelId: 2000 }
  assert.deepEqual(guestInvitationRecipient(inquiry, '42'), { email: 'guest@example.com', kind: 'inquiry' })
  assert.equal(guestInvitationRecipient({ ...inquiry, channelId: 2002 }, '42'), null)
  assert.equal(guestInvitationRecipient({ ...inquiry, source: 'rn-et-12345678-1234-1234-1234-123456789012' }, '42'), null)
  assert.equal(guestInvitationRecipient({ ...booking, guestEmail: 'invalid' }, '42'), null)
  assert.equal(guestInvitationRecipient(booking, '43'), null)
})

test('email and reservation identifier must both match', () => {
  assert.equal(bookingMatchesIdentity(booking, 'guest@example.com', '42'), true)
  assert.equal(bookingMatchesIdentity(booking, 'guest@example.com', 'rn-2604'), true)
  assert.equal(bookingMatchesIdentity(booking, 'guest@example.com', 'abc123'), true)
  assert.equal(bookingMatchesIdentity(booking, 'other@example.com', '42'), false)
  assert.equal(bookingMatchesIdentity(booking, 'guest@example.com', '43'), false)
})

test('cancelled and unconfirmed reservations do not authenticate an account', () => {
  for (const status of ['cancelled', 'pending', 'ownerStay', 'expired', null]) {
    assert.equal(bookingMatchesIdentity({ ...booking, status }, 'guest@example.com', '42'), false)
  }
})

test('missing email and empty identifiers cannot authenticate', () => {
  assert.equal(bookingMatchesIdentity({ ...booking, guestEmail: null }, 'guest@example.com', '42'), false)
  assert.equal(bookingMatchesIdentity(booking, '', '42'), false)
  assert.equal(bookingMatchesIdentity(booking, 'guest@example.com', ''), false)
})

test('identity remains verifiable after a stay; access windows are enforced separately', () => {
  assert.equal(bookingMatchesIdentity({ ...booking, status: 'modified' }, ' GUEST@example.com ', ' RN-2604 '), true)
})

test('one local inquiry can exercise email verification without permitting other inquiries or production use', () => {
  const inquiry = { ...booking, status: 'inquiry' }
  const config = { nodeEnv: 'development', origin: 'http://localhost:3000', databaseUrl: 'http://127.0.0.1:54321', inquiryId: '42' }
  assert.equal(bookingMatchesIdentity(inquiry, 'guest@example.com', '42'), false)
  assert.equal(bookingMatchesLocalTestInquiry(inquiry, 'guest@example.com', '42', config), true)
  assert.equal(bookingMatchesLocalTestInquiry(inquiry, 'other@example.com', '42', config), false)
  assert.equal(bookingMatchesLocalTestInquiry(inquiry, 'guest@example.com', '43', config), false)
  assert.equal(bookingMatchesLocalTestInquiry(inquiry, 'guest@example.com', '42', { ...config, inquiryId: '43' }), false)
  assert.equal(bookingMatchesLocalTestInquiry(inquiry, 'guest@example.com', '42', { ...config, nodeEnv: 'production' }), false)
  assert.equal(bookingMatchesLocalTestInquiry(inquiry, 'guest@example.com', '42', { ...config, databaseUrl: 'https://remote.example' }), false)
})
