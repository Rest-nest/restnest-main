interface BookingIdentity {
  id: number | string
  reservationId?: string | null
  confirmationCode?: string | null
  guestEmail?: string | null
  status?: string | null
}

export function bookingMatchesDirectInquiry(booking: BookingIdentity & { channelId?: number | string | null }, email: string) {
  const normalizedEmail = email.trim().toLowerCase()
  return Boolean(normalizedEmail) && booking.status === 'inquiry' && Number(booking.channelId) === 2000
    && booking.guestEmail?.trim().toLowerCase() === normalizedEmail
}

export function bookingMatchesIdentity(booking: BookingIdentity, email: string, number: string): boolean {
  const normalizedEmail = email.trim().toLowerCase()
  const normalizedNumber = number.trim().toLowerCase()
  if (!normalizedEmail || !normalizedNumber || !['new', 'modified', 'confirmed'].includes(booking.status ?? '')) return false
  return booking.guestEmail?.trim().toLowerCase() === normalizedEmail
    && [booking.id, booking.reservationId, booking.confirmationCode].some((value) =>
      value != null && String(value).trim().toLowerCase() === normalizedNumber,
    )
}

export function guestInvitationRecipient(
  booking: BookingIdentity & { channelId?: number | string | null; source?: string | null },
  number: string,
) {
  const email = booking.guestEmail?.trim().toLowerCase() ?? ''
  if (String(booking.id) !== number || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null

  if (bookingMatchesDirectInquiry(booking, email) && !/^(rn-et|rn-card|restnest)-[0-9a-f-]{36}$/i.test(booking.source ?? '')) {
    return { email, kind: 'inquiry' as const }
  }
  return bookingMatchesIdentity(booking, email, number) ? { email, kind: 'stay' as const } : null
}

/** Exercise email verification against one real inquiry without confirming it in Hostaway. */
export function bookingMatchesLocalTestInquiry(
  booking: BookingIdentity,
  email: string,
  number: string,
  config: { nodeEnv?: string; origin?: string; databaseUrl?: string; inquiryId?: string },
): boolean {
  let usesLocalDatabase = false
  try {
    const databaseUrl = new URL(config.databaseUrl ?? '')
    usesLocalDatabase = databaseUrl.protocol === 'http:'
      && ['127.0.0.1', 'localhost', '::1'].includes(databaseUrl.hostname)
  } catch {
    usesLocalDatabase = false
  }
  return config.nodeEnv === 'development'
    && config.origin === 'http://localhost:3000'
    && usesLocalDatabase
    && booking.status === 'inquiry'
    && Boolean(config.inquiryId)
    && String(booking.id) === config.inquiryId
    && bookingMatchesIdentity({ ...booking, status: 'new' }, email, number)
}
