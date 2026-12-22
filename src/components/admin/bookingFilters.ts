import type { PortalBookingRow } from './PortalBookingDialog';

export const bookingOptions = [
  ['all', 'All statuses'],
  ['confirmed', 'Confirmed'],
  ['inquiry', 'Inquiry'],
  ['cancelled', 'Cancelled'],
  ['tentative', 'Tentative'],
  ['awaiting-confirmation', 'Awaiting confirmation'],
] as const;

export const stayOptions = [
  ['all', 'All stays'],
  ['upcoming', 'Upcoming'],
  ['in-house', 'In-house'],
  ['past', 'Past'],
] as const;

export type BookingFilter = typeof bookingOptions[number][0];
export type StayFilter = typeof stayOptions[number][0];

function bookingStatus(row: PortalBookingRow) {
  if (row.status === 'cancelled' || row.status === 'lost') return 'cancelled';
  if (row.hostawayStatus === 'inquiry') return 'inquiry';
  if (row.status === 'tentative') return 'tentative';
  // Checked-in and checked-out reservations have also been confirmed.
  return 'confirmed';
}

function stayStatus(row: PortalBookingRow, today: string) {
  return row.end <= today ? 'past' : row.start > today ? 'upcoming' : 'in-house';
}

export function displayStatus(row: PortalBookingRow, today: string) {
  const status = bookingStatus(row);
  return status === 'confirmed' ? stayStatus(row, today) : status;
}

export function filterBookings(
  rows: PortalBookingRow[], today: string, search: string,
  booking: BookingFilter, stay: StayFilter, pendingTransfer: (row: PortalBookingRow) => boolean,
) {
  const bookingCounts = { all: 0, confirmed: 0, inquiry: 0, cancelled: 0, tentative: 0, 'awaiting-confirmation': 0 };
  const stayCounts = { all: 0, upcoming: 0, 'in-house': 0, past: 0 };
  const query = search.trim().toLowerCase();
  const visible = rows.filter(row => {
    if (query && ![row.guest, row.email, row.home, row.number, row.hostawayId].join(' ').toLowerCase().includes(query)) return false;
    const status = bookingStatus(row);
    const period = stayStatus(row, today);
    // Proposed or cancelled dates never count as guests currently in house.
    const inHouseEligible = period !== 'in-house' || status === 'confirmed';
    const pending = pendingTransfer(row);
    const matchesBooking = booking === 'all' || booking === status || (booking === 'awaiting-confirmation' && pending);
    const matchesStay = stay === 'all' || (stay === period && inHouseEligible);

    // Each dropdown previews the result size if just that choice changes.
    if (matchesStay) {
      bookingCounts.all++;
      bookingCounts[status]++;
      if (pending) bookingCounts['awaiting-confirmation']++;
    }
    if (matchesBooking) {
      stayCounts.all++;
      if (inHouseEligible) stayCounts[period]++;
    }
    return matchesBooking && matchesStay;
  });
  return { visible, bookingCounts, stayCounts };
}
