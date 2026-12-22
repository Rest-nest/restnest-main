import { FormEvent, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useBookings } from '../../hooks/useBookings';
import { hostawayTransferRequest } from '../../services/hostawayService';
import { demoBookings, demoOffers, type PortalRequest } from '../../../restnest-nextjs/src/lib/guest-portal/catalog';
import styles from './GuestPortalOperations.module.css';
import { GuestPortalSettings } from './GuestPortalSettings';
import { PortalHomes } from './PortalHomes';
import { PortalBookingDialog, type PortalBookingRow } from './PortalBookingDialog';
import { InquiryInviteDialog } from './InquiryInviteDialog';
import { PortalGuestDialog, type PortalGuestProfile } from './PortalGuestDialog';
import { PortalRewards } from './PortalRewards';
import type { Booking } from '../../lib/supabase';

export type GuestOperationsSection = 'Today' | 'Bookings' | 'Homes' | 'Guests' | 'Rewards' | 'Services' | 'Support' | 'Settings';
type Offer = { id: string; title: string; description: string; category: string; price_cents: number | null; currency: string; active: boolean; area_id: string | null };
type StaffRequest = PortalRequest & { guest_email: string; reservation_id: string };
const field = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#667085]';
const secondary = 'rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-800 shadow-sm hover:bg-gray-50 disabled:opacity-50';
const sectionDescriptions: Record<GuestOperationsSection, string> = {
  Today: 'Hostaway-synchronized stays together with RestNest guest requests.',
  Bookings: 'Review reservations, stay dates, and payment status.',
  Homes: 'Review Hostaway listing details and manage RestNest guide fallbacks and local knowledge.',
  Guests: 'Review guests imported from Hostaway reservations and their linked stays.',
  Rewards: 'Manage RestNest rewards calculated from synchronized booking and payment status.',
  Services: 'Manage RestNest experiences and stay extras.',
  Support: 'Review requests submitted through the RestNest Guest Portal.',
  Settings: 'Set RestNest Guest Portal access and content rules.',
};
const money = (value: number, currency = 'CAD') => new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(value);
const paymentLabels: Record<Booking['payment_status'], string> = {
  pending: 'Pending',
  partial: 'Partially paid',
  paid: 'Paid in full',
  refunded: 'Refunded',
};
const bookingStatusFilters = [
  ['all', 'All'],
  ['upcoming', 'Upcoming'],
  ['in-house', 'In-house'],
  ['past', 'Past'],
  ['cancelled', 'Cancelled'],
  ['inquiry', 'Inquiries'],
  ['tentative', 'Tentative'],
] as const;
type BookingFilter = typeof bookingStatusFilters[number][0] | 'awaiting-confirmation';
type TransferResolution = 'received' | 'cancelled';
type TransferAction = { booking: PortalBookingRow; resolution: TransferResolution };

function TransferConfirmation({ action, pending, onClose, onConfirm }: {
  action: TransferAction;
  pending: boolean;
  onClose: () => void;
  onConfirm: (dueCents: number) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState('');
  const [liveDueCents, setLiveDueCents] = useState<number | null>(null);
  const { booking, resolution } = action;
  const receiving = resolution === 'received';
  const liveId = hostawayTransferId(booking);
  const dueCents = liveId ? liveDueCents : Math.round((booking.deposit || booking.total) * 100);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    cancelButton.current?.focus();
    return () => { element?.close(); };
  }, []);

  useEffect(() => {
    if (!liveId) return;
    const controller = new AbortController();
    hostawayTransferRequest<{ dueCents: number }>(liveId, undefined, controller.signal)
      .then(({ dueCents }) => {
        if (!Number.isSafeInteger(dueCents) || dueCents < 1) throw new Error('The transfer amount could not be verified.');
        if (!controller.signal.aborted) setLiveDueCents(dueCents);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'The transfer could not be loaded.'); });
    return () => controller.abort();
  }, [liveId]);

  async function confirm() {
    if (pending || dueCents === null) return;
    setError('');
    try {
      await onConfirm(dueCents);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the e-transfer. Check the booking before retrying.');
    }
  }

  return <dialog
    ref={dialog}
    className={`${styles.bookingDialog} ${styles.transferDialog}`}
    aria-labelledby="transfer-confirmation-title"
    aria-describedby="transfer-confirmation-description"
    onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}
  >
    <h2 id="transfer-confirmation-title" className="font-serif text-2xl">
      {receiving ? 'Confirm e-transfer' : 'Cancel e-transfer'}
    </h2>
    <p id="transfer-confirmation-description" className="mt-2 text-sm leading-6 text-gray-600">
      {liveId
        ? receiving ? 'Confirm only after this amount has arrived in your bank account. RestNest records the receipt and confirms the booking in Hostaway.'
          : 'This cancels the unpaid request in Hostaway.'
        : receiving ? 'This marks the payment as received and confirms the staging booking.'
          : 'This cancels the pending e-transfer and its staging booking.'}
    </p>
    <dl className="my-5 space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
      <div className="flex flex-wrap justify-between gap-x-4"><dt className="text-gray-600">Booking</dt><dd className="font-medium">#{booking.number}</dd></div>
      <div className="flex flex-wrap justify-between gap-x-4"><dt className="text-gray-600">Transfer amount</dt><dd className="font-medium tabular-nums">{dueCents === null ? error ? 'Unavailable' : 'Loading…' : `${money(dueCents / 100, booking.currency)} ${booking.currency}`}</dd></div>
    </dl>
    {error ? <p role="alert" className="mb-4 text-sm text-red-700">{error}{liveId && <> <a className="underline" href={`https://dashboard.hostaway.com/reservations/${liveId}`} target="_blank" rel="noopener noreferrer">Open in Hostaway</a></>}</p> : null}
    <footer className="flex flex-wrap justify-end gap-2">
      <button ref={cancelButton} type="button" disabled={pending} className={secondary} onClick={onClose}>Go back</button>
      <button type="button" disabled={pending || dueCents === null} className={`rounded-lg ${styles.confirmTransfer}`} onClick={() => void confirm()}>
        {pending ? 'Saving…' : receiving ? 'Confirm receipt' : 'Cancel transfer'}
      </button>
    </footer>
  </dialog>;
}

function isPendingStagingTransfer(booking: PortalBookingRow) {
  return booking.platform === 'restnest_staging' && booking.paymentMethod === 'etransfer'
    && booking.status === 'tentative' && booking.payment === 'pending';
}

function hostawayTransferId(booking: PortalBookingRow) {
  if (booking.platform === 'restnest_staging' || booking.paymentMethod !== 'etransfer') return null;
  return /^HA-([1-9]\d*)$/.exec(booking.number)?.[1] ?? null;
}

function isPendingTransfer(booking: PortalBookingRow) {
  return isPendingStagingTransfer(booking)
    || (Boolean(hostawayTransferId(booking)) && booking.payment === 'pending' && ['tentative', 'confirmed'].includes(booking.status));
}

const additionalPreviewBookings: PortalBookingRow[] = [
  { id: 'DEMO-2612', guestId: 'demo-james', number: 'DEMO-2612', guest: 'James Okafor', email: 'james@example.com', home: 'Belmont Estate', start: '2026-09-29', end: '2026-10-04', adults: 9, children: 0, total: 24000, currency: 'CAD', payment: 'paid', status: 'confirmed', platform: 'direct', notes: '', deposit: 24000, depositPaid: true },
  { id: 'DEMO-2650', guestId: 'demo-ryan', number: 'DEMO-2650', guest: 'Ryan Mitchell', email: 'ryan@example.com', home: 'Lakeside Luxe', start: '2026-10-15', end: '2026-10-19', adults: 5, children: 0, total: 9800, currency: 'CAD', payment: 'paid', status: 'confirmed', platform: 'direct', notes: '', deposit: 9800, depositPaid: true },
  { id: 'DEMO-2633', guestId: 'demo-sofia', number: 'DEMO-2633', guest: 'Sofia Marchetti', email: 'sofia@example.com', home: 'Caban Penthouse', start: '2026-11-10', end: '2026-11-14', adults: 2, children: 0, total: 6400, currency: 'CAD', payment: 'partial', status: 'confirmed', platform: 'direct', notes: '', deposit: 3200, depositPaid: true },
];
export function GuestPortalOperations({ section, onSectionChange, onGuides }: { section: GuestOperationsSection; onSectionChange: (section: GuestOperationsSection) => void; onGuides: () => void }) {
  const bookingTableTop = useRef<HTMLElement>(null);
  const guestTableTop = useRef<HTMLElement>(null);
  const requestListTop = useRef<HTMLElement>(null);
  const [selectedBooking, setSelectedBooking] = useState<PortalBookingRow | null>(null);
  const [transferAction, setTransferAction] = useState<TransferAction | null>(null);
  const [resolvingTransferId, setResolvingTransferId] = useState<string | null>(null);
  const [selectedGuestId, setSelectedGuestId] = useState<string | null>(null);
  const [previewEdits, setPreviewEdits] = useState<Record<string, Partial<PortalBookingRow>>>({});
  const [demo] = useState(import.meta.env.VITE_ENABLE_GUEST_PORTAL_OPERATIONS !== 'true');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<BookingFilter>('all');
  const [bookingPage, setBookingPage] = useState(1);
  const [bookingPageSize, setBookingPageSize] = useState(10);
  const [guestPage, setGuestPage] = useState(1);
  const [guestPageSize, setGuestPageSize] = useState(10);
  const [requestPage, setRequestPage] = useState(1);
  const [requestPageSize, setRequestPageSize] = useState(10);
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(null);
  const [inquiryInvite, setInquiryInvite] = useState<{ id: number; guest: string } | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [requests, setRequests] = useState<StaffRequest[]>([]);
  const [areas, setAreas] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ title: '', description: '', category: 'Concierge', price: '', area: '' });
  const [responses, setResponses] = useState<Record<string, string>>({});
  const { bookings, loading, error: bookingsError, updateBooking, refetch } = useBookings(!demo && section === 'Bookings');
  const enabled = import.meta.env.VITE_ENABLE_GUEST_PORTAL_OPERATIONS === 'true';

  useEffect(() => {
    if (demo) {
      setOffers(demoOffers.map(item => ({ id: item.id, title: item.title, description: item.description, category: item.category, price_cents: item.priceCents, currency: item.currency, active: true, area_id: null })));
      setRequests([{ id: 'demo-request', topic: 'Arrival & access', message: 'Could you confirm where to park on arrival?', status: 'open', reply: null, created_at: '2026-10-05T10:00:00Z', guest_email: 'alex@example.com', reservation_id: 'DEMO-2604' }]);
      setAreas([]);
      return;
    }
    if (!enabled) return;
    let cancelled = false;
    setBusy(true); setError('');
    Promise.all([
      supabase.from('guest_service_offers').select('id,title,description,category,price_cents,currency,active,area_id').order('title'),
      supabase.from('guest_support_requests').select('id,topic,message,status,reply,created_at,guest_email,reservation_id').order('created_at', { ascending: false }).limit(100),
      supabase.from('guest_guide_areas').select('id,name').order('name'),
    ]).then(([offerResult, requestResult, areaResult]) => {
      if (cancelled) return;
      const failure = offerResult.error || requestResult.error || areaResult.error;
      if (failure) throw failure;
      setOffers(offerResult.data ?? []); setRequests(requestResult.data as StaffRequest[] ?? []); setAreas(areaResult.data ?? []);
    }).catch(() => { if (!cancelled) setError('Portal operations could not be loaded. Please refresh and try again.'); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [demo, enabled]);

  const rows: PortalBookingRow[] = demo ? [...demoBookings.map(item => ({ id: item.number, guestId: 'demo-alexandra', number: item.number, guest: item.guestName, email: 'alex.chen@example.com', home: item.listingName, start: item.checkIn, end: item.checkOut, adults: item.guests, children: 0, payment: (item.balance ? 'partial' : 'paid') as Booking['payment_status'], status: 'confirmed' as Booking['status'], platform: 'direct', notes: '', deposit: item.total - item.balance, depositPaid: true, currency: 'CAD', total: item.total, ...previewEdits[item.number] })), ...additionalPreviewBookings.map(item => ({ ...item, ...previewEdits[item.id] }))]
    : bookings.map(item => ({ id: item.id, guestId: item.guest_id, number: item.confirmation_code || item.id, guest: `${item.guest?.first_name ?? ''} ${item.guest?.last_name ?? ''}`.trim() || 'Guest', email: item.guest?.email ?? '', home: item.booking_property_title || item.property?.title || 'Property', start: item.check_in_date, end: item.check_out_date, adults: item.guests_adults, children: item.guests_children, payment: item.payment_status, status: item.is_cancelled ? 'cancelled' : item.status, platform: item.platform ?? '', notes: item.special_requests ?? '', paymentMethod: item.payment_method, deposit: item.deposit_amount ?? 0, depositPaid: item.deposit_paid, currency: item.currency, total: item.total_price ?? 0,
      hostawayId: item.hostaway_reservation_id, hostawayStatus: item.hostaway_status }));
  const guestGroups = new Map<string, PortalGuestProfile>();
  for (const row of rows) {
    const id = row.guestId ? `guest:${row.guestId}` : `booking:${row.id}`;
    const existing = guestGroups.get(id);
    if (existing) existing.bookings.push(row);
    else guestGroups.set(id, { id, name: row.guest, email: row.email, bookings: [row] });
  }
  const guests = Array.from(guestGroups.values());
  const visibleGuests = guests.filter(guest => `${guest.name} ${guest.email}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const guestPageCount = Math.max(1, Math.ceil(visibleGuests.length / guestPageSize));
  const currentGuestPage = Math.min(guestPage, guestPageCount);
  const guestStart = (currentGuestPage - 1) * guestPageSize;
  const paginatedGuests = visibleGuests.slice(guestStart, guestStart + guestPageSize);
  const guestPages = Array.from({ length: guestPageCount }, (_, index) => index + 1).filter(page =>
    page === 1 || page === guestPageCount || Math.abs(page - currentGuestPage) <= 1,
  );
  const selectedGuest = selectedGuestId ? guestGroups.get(selectedGuestId) : null;
  async function resolveTransfer(booking: PortalBookingRow, resolution: TransferResolution, dueCents: number) {
    if (demo || resolvingTransferId || !isPendingTransfer(booking)) {
      throw new Error('This e-transfer cannot be updated right now.');
    }
    setResolvingTransferId(booking.id);
    setError('');
    setNotice('');
    try {
      const liveId = hostawayTransferId(booking);
      if (liveId) {
        await hostawayTransferRequest(liveId, { action: resolution, dueCents });
      } else {
        const { error } = await supabase.rpc('resolve_staging_etransfer', {
          target_booking: booking.id, resolution,
        });
        if (error) throw new Error('Could not update the staging e-transfer. Check the booking before retrying.');
      }
      await refetch();
      setTransferAction(null);
      setSelectedBooking(current => current?.id === booking.id ? null : current);
      setNotice(resolution === 'received'
        ? `E-transfer confirmed for #${booking.number}.`
        : `E-transfer cancelled for #${booking.number}.`);
    } finally {
      setResolvingTransferId(null);
    }
  }

  async function saveSelectedBooking(values: Partial<Booking>) {
    if (!selectedBooking) return;
    if (!demo) await updateBooking(selectedBooking.id, values);
    else setPreviewEdits(previous => ({ ...previous, [selectedBooking.id]: { start: values.check_in_date, end: values.check_out_date, adults: values.guests_adults, children: values.guests_children, total: values.total_price, deposit: values.deposit_amount, depositPaid: values.deposit_paid, payment: values.payment_status, status: values.status, notes: values.special_requests } }));
    setNotice(demo ? 'Booking updated in the local preview.' : 'RestNest booking updated. This does not change the Hostaway reservation.');
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const statusOf = (row: PortalBookingRow) => {
    if (row.status === 'cancelled' || row.status === 'lost') return 'cancelled';
    if (row.hostawayStatus === 'inquiry') return 'inquiry';
    if (row.status === 'tentative') return 'tentative';
    return row.end <= today ? 'past' : row.start > today ? 'upcoming' : 'in-house';
  };
  const bookingSearch = search.trim().toLowerCase();
  const matchingBookings = rows.filter(row => `${row.guest} ${row.email} ${row.home} ${row.number} ${row.hostawayId ?? ''}`.toLowerCase().includes(bookingSearch));
  const inquiryCount = matchingBookings.filter(row => statusOf(row) === 'inquiry').length;
  const awaitingConfirmation = demo ? [] : matchingBookings.filter(isPendingTransfer);
  const awaitingConfirmationSelected = filter === 'awaiting-confirmation';
  const visible = awaitingConfirmationSelected
    ? awaitingConfirmation
    : matchingBookings.filter(row => filter === 'all' || statusOf(row) === filter);
  const bookingPageCount = Math.max(1, Math.ceil(visible.length / bookingPageSize));
  const currentBookingPage = Math.min(bookingPage, bookingPageCount);
  const bookingStart = (currentBookingPage - 1) * bookingPageSize;
  const paginatedBookings = visible.slice(bookingStart, bookingStart + bookingPageSize);
  const bookingPages = Array.from({ length: bookingPageCount }, (_, index) => index + 1).filter(page =>
    page === 1 || page === bookingPageCount || Math.abs(page - currentBookingPage) <= 1,
  );
  const radarBookings = rows
    .filter(row => row.end >= today && ['in-house', 'upcoming', 'tentative', 'inquiry'].includes(statusOf(row)))
    .sort((first, second) => {
      const firstInHouse = statusOf(first) === 'in-house';
      const secondInHouse = statusOf(second) === 'in-house';
      if (firstInHouse !== secondInHouse) return firstInHouse ? -1 : 1;
      return first.start.localeCompare(second.start);
    })
    .slice(0, 5);
  const displayedBookings = section === 'Today' ? radarBookings : paginatedBookings;
  const requestPageCount = Math.max(1, Math.ceil(requests.length / requestPageSize));
  const currentRequestPage = Math.min(requestPage, requestPageCount);
  const requestStart = (currentRequestPage - 1) * requestPageSize;
  const paginatedRequests = requests.slice(requestStart, requestStart + requestPageSize);
  const requestPages = Array.from({ length: requestPageCount }, (_, index) => index + 1).filter(page =>
    page === 1 || page === requestPageCount || Math.abs(page - currentRequestPage) <= 1,
  );

  useEffect(() => {
    setBookingPage(1);
  }, [search, filter, demo, bookingPageSize]);

  useEffect(() => {
    setGuestPage(1);
  }, [search, demo, guestPageSize]);

  useEffect(() => {
    setRequestPage(1);
    setExpandedRequestId(null);
  }, [requestPageSize]);

  function goToBookingPage(nextPage: number) {
    setBookingPage(nextPage);
    requestAnimationFrame(() => bookingTableTop.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    }));
  }

  function goToGuestPage(nextPage: number) {
    setGuestPage(nextPage);
    requestAnimationFrame(() => guestTableTop.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    }));
  }

  function goToRequestPage(nextPage: number) {
    setRequestPage(nextPage);
    setExpandedRequestId(null);
    requestAnimationFrame(() => requestListTop.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    }));
  }

  async function saveOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setNotice('');
    const amount = draft.price.trim() ? Number(draft.price) : null;
    if (amount != null && (!Number.isFinite(amount) || amount < 0 || amount > 100000)) { setError('Enter a price between 0 and 100,000.'); return; }
    const item = { title: draft.title.trim(), description: draft.description.trim(), category: draft.category, price_cents: amount == null ? null : Math.round(amount * 100), currency: 'CAD', area_id: draft.area || null, active: false };
    if (!item.title) return;
    setBusy(true);
    try {
      if (demo) setOffers(previous => [...previous, { ...item, id: crypto.randomUUID() }]);
      else { const { data, error: failure } = await supabase.from('guest_service_offers').insert(item).select('id,title,description,category,price_cents,currency,active,area_id').single(); if (failure) throw failure; setOffers(previous => [...previous, data]); }
      setDraft({ title: '', description: '', category: 'Concierge', price: '', area: '' }); setNotice(demo ? 'Saved in the local preview. No database changes.' : 'Service saved as a draft. Publish when ready.');
    } catch { setError('Service could not be saved.'); } finally { setBusy(false); }
  }

  async function toggleOffer(offer: Offer) {
    setBusy(true); setError('');
    try {
      if (!demo) { const { error: failure } = await supabase.from('guest_service_offers').update({ active: !offer.active }).eq('id', offer.id); if (failure) throw failure; }
      setOffers(previous => previous.map(item => item.id === offer.id ? { ...item, active: !item.active } : item));
    } catch { setError('Service visibility could not be changed.'); } finally { setBusy(false); }
  }

  async function replyToRequest(request: StaffRequest, status: StaffRequest['status']) {
    const reply = (responses[request.id] ?? request.reply ?? '').trim();
    if (status === 'resolved' && !reply) { setError('Add a reply before resolving the request.'); return; }
    setBusy(true); setError('');
    try {
      if (!demo) { const { error: failure } = await supabase.from('guest_support_requests').update({ status, reply: reply || null }).eq('id', request.id); if (failure) throw failure; }
      setRequests(previous => previous.map(item => item.id === request.id ? { ...item, status, reply: reply || null } : item));
      setNotice(demo ? 'Updated in the preview only.' : 'Saved. The guest can see this response in Help.');
    } catch { setError('The response could not be saved.'); } finally { setBusy(false); }
  }

  return <div className={`${styles.workspace} flex flex-col gap-6`}>
    <header className={styles.sectionHeader}><div><h1>{section === 'Guests' ? 'Stay guests' : section === 'Homes' ? 'Homes & house guides' : section}</h1><p>{sectionDescriptions[section]}</p></div></header>
    {error || (!demo && bookingsError) ? <p role="alert" className="text-sm text-red-700">{error || bookingsError}</p> : null}
    {notice ? <p role="status" className="border-l-2 border-[#667085] bg-gray-50 p-3 text-sm">{notice}</p> : null}
    {busy || (!demo && loading) ? <p role="status" className="text-sm">Loading…</p> : null}
    {section === 'Today' ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[['Guests in house', rows.filter(row => statusOf(row) === 'in-house').length], ['Arrivals today', rows.filter(row => row.start === today && !['cancelled', 'lost'].includes(row.status)).length], ['Departures today', rows.filter(row => row.end === today && !['cancelled', 'lost'].includes(row.status)).length], ['Open requests', requests.filter(item => item.status !== 'resolved').length]].map(([label, value]) => <article className="restnest-card p-6" key={label}><p className="text-sm text-gray-500">{label}</p><p className="mt-3 text-3xl font-light">{value}</p></article>)}</div> : null}
    {section === 'Today' || section === 'Bookings' ? <section ref={bookingTableTop} className="restnest-card scroll-mt-6 p-6" aria-label={section === 'Bookings' ? 'Booking results' : undefined}>
      {section === 'Bookings' ? <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div role="group" aria-label="Filter bookings" className="flex min-w-0 grow basis-[42rem] flex-wrap gap-2">
          {bookingStatusFilters.map(([value, label]) => <button
            key={value}
            type="button"
            className={filter === value ? styles.filterActive : styles.filterButton}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >{label}{value === 'inquiry' ? <span className={styles.filterCount}>{inquiryCount}</span> : null}</button>)}
          {!demo ? <button
            type="button"
            className={awaitingConfirmationSelected ? styles.filterActive : styles.filterButton}
            aria-pressed={awaitingConfirmationSelected}
            onClick={() => setFilter('awaiting-confirmation')}
          >
            Awaiting confirmation <span className={styles.filterCount}>{awaitingConfirmation.length}</span>
          </button> : null}
        </div>
        <label className="block w-full text-sm sm:w-72">
          Search bookings
          <input type="search" className={`mt-1.5 min-h-10 ${field}`} placeholder="Guest, email, home or reservation" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
      </div> : <div className="mb-5 flex flex-wrap justify-between gap-4">
        <h2 className="text-2xl font-light">On your radar</h2>
        <p className="self-end text-sm text-gray-500">Next 5 active reservations</p>
      </div>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b text-gray-500">
              <th scope="col">Booking / guest</th>
              <th scope="col">Home</th>
              <th scope="col">Dates</th>
              <th scope="col">Payment</th>
              <th scope="col">Status</th>
              {section === 'Bookings' && !demo ? <th scope="col">Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {displayedBookings.map(row => {
              const pendingTransfer = isPendingTransfer(row);
              const transferId = hostawayTransferId(row);
              const hostawayId = row.hostawayId;
              const canInvite = hostawayId && statusOf(row) !== 'cancelled' &&
                (['new', 'modified', 'confirmed'].includes(row.hostawayStatus ?? '') ||
                  (row.hostawayStatus === 'inquiry' && !pendingTransfer));
              return <tr className="border-b" key={row.id}>
                <td>
                  <button type="button" className="text-left font-semibold hover:text-[#344054]" onClick={() => setSelectedBooking(row)} aria-label={`Open booking ${row.number} for ${row.guest}`}>{row.guest}</button>
                  <p className="text-xs text-gray-500">{row.number} | {row.platform || 'Unknown channel'}</p>
                </td>
                <td>{row.home}<p className="mt-1 text-xs text-gray-500">{row.adults + row.children} guests</p></td>
                <td className="whitespace-nowrap">{row.start} &mdash; {row.end}</td>
                <td>
                  <div className={styles.bookingPayment}>
                    <strong>{money(row.total, row.currency)}</strong>
                    <span className={styles.paymentBadge} data-status={row.payment}>
                      {pendingTransfer ? 'E-transfer pending' : paymentLabels[row.payment]}
                    </span>
                  </div>
                </td>
                <td className="capitalize">{statusOf(row) === 'inquiry'
                  ? <span className={styles.paymentBadge} data-status="pending">Inquiry</span>
                  : statusOf(row)}</td>
                {section === 'Bookings' && !demo ? <td><div className="flex flex-wrap gap-2">
                  {pendingTransfer ? <button
                    type="button"
                    className={styles.confirmTransfer}
                    disabled={resolvingTransferId !== null}
                    onClick={() => setTransferAction({ booking: row, resolution: 'received' })}
                    aria-label={`Confirm e-transfer for booking ${row.number}`}
                  >
                    {resolvingTransferId === row.id ? 'Confirming…' : 'Confirm e-transfer'}
                  </button> : null}
                  {canInvite ? <>
                    <button type="button" className={styles.tableAction}
                      onClick={() => setInquiryInvite({ id: hostawayId, guest: row.guest })}>Guest invitation</button>
                    <a href={`https://dashboard.hostaway.com/reservations/${hostawayId}`}
                      target="_blank" rel="noopener noreferrer" className={secondary}>Open in Hostaway</a>
                  </> : !pendingTransfer && transferId ? <a href={`https://dashboard.hostaway.com/reservations/${transferId}`}
                    target="_blank" rel="noopener noreferrer" className={secondary}>Manage in Hostaway</a> : null}
                </div></td> : null}
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      {displayedBookings.length === 0 ? <p className="py-5 text-sm text-gray-500">{section === 'Today'
        ? 'No active reservations need attention.'
        : awaitingConfirmationSelected && !bookingSearch
          ? 'No e-transfers are awaiting confirmation.'
          : 'No bookings match these filters.'}</p> : null}{section === 'Bookings' && visible.length > 0 ? <div className={styles.pagination}><p className={styles.paginationSummary}>Showing <strong>{bookingStart + 1}–{Math.min(bookingStart + bookingPageSize, visible.length)}</strong> of <strong>{visible.length}</strong> bookings</p><label className={styles.pageSize}>Rows per page<select value={bookingPageSize} onChange={event => setBookingPageSize(Number(event.target.value))}>{[10, 25, 50].map(size => <option key={size} value={size}>{size}</option>)}</select></label><nav className={styles.pageControls} aria-label="Booking pages"><button type="button" disabled={currentBookingPage === 1} onClick={() => goToBookingPage(currentBookingPage - 1)}>Previous</button>{bookingPages.map((page, index) => <span key={page} className={styles.pageItem}>{index > 0 && page - bookingPages[index - 1] > 1 ? <span className={styles.ellipsis} aria-hidden="true">…</span> : null}<button type="button" aria-label={`Page ${page}`} aria-current={page === currentBookingPage ? 'page' : undefined} onClick={() => goToBookingPage(page)}>{page}</button></span>)}<button type="button" disabled={currentBookingPage === bookingPageCount} onClick={() => goToBookingPage(currentBookingPage + 1)}>Next</button></nav></div> : null}</section> : null}
    {section === 'Homes' ? <><PortalHomes preview={demo} /><button type="button" className={secondary} disabled={import.meta.env.VITE_ENABLE_GUEST_GUIDES !== 'true'} onClick={onGuides}>Open shared content manager</button></> : null}
    {section === 'Guests' ? <section ref={guestTableTop} className="restnest-card scroll-mt-6 p-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs uppercase tracking-widest text-[#344054]">Guest directory</p><h2 className="mt-2">Your guests</h2></div>
        <label className="text-sm">Search guests<input type="search" className={field} placeholder="Name or email" value={search} onChange={event => setSearch(event.target.value)} /></label>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th scope="col">Guest</th><th scope="col">Stays</th><th scope="col">Booking value</th><th scope="col">Profile</th></tr></thead><tbody>{paginatedGuests.map(guest => { const currencies = new Set(guest.bookings.map(booking => booking.currency)); const bookingValue = guest.bookings.filter(booking => !['cancelled', 'lost'].includes(booking.status)).reduce((total, booking) => total + booking.total, 0); return <tr key={guest.id} className="border-b"><td><strong>{guest.name}</strong><p className="mt-1 text-xs text-gray-500">{guest.email || 'Email not available'}</p></td><td>{guest.bookings.length}</td><td>{currencies.size === 1 ? money(bookingValue, guest.bookings[0].currency) : 'Multiple currencies'}</td><td><button type="button" className={secondary} onClick={() => setSelectedGuestId(guest.id)} aria-label={`View guest ${guest.name}`}>View guest</button></td></tr>; })}</tbody></table></div>
      {visibleGuests.length === 0 ? <p className="py-5 text-sm text-gray-500">No guests match this search.</p> : null}
      {visibleGuests.length > 0 ? <div className={styles.pagination}>
        <p className={styles.paginationSummary}>Showing <strong>{guestStart + 1}–{Math.min(guestStart + guestPageSize, visibleGuests.length)}</strong> of <strong>{visibleGuests.length}</strong> guests</p>
        <label className={styles.pageSize}>Rows per page<select value={guestPageSize} onChange={event => setGuestPageSize(Number(event.target.value))}>{[10, 25, 50].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
        <nav className={styles.pageControls} aria-label="Guest pages"><button type="button" disabled={currentGuestPage === 1} onClick={() => goToGuestPage(currentGuestPage - 1)}>Previous</button>{guestPages.map((page, index) => <span key={page} className={styles.pageItem}>{index > 0 && page - guestPages[index - 1] > 1 ? <span className={styles.ellipsis} aria-hidden="true">…</span> : null}<button type="button" aria-label={`Page ${page}`} aria-current={page === currentGuestPage ? 'page' : undefined} onClick={() => goToGuestPage(page)}>{page}</button></span>)}<button type="button" disabled={currentGuestPage === guestPageCount} onClick={() => goToGuestPage(currentGuestPage + 1)}>Next</button></nav>
      </div> : null}
    </section> : null}
    {section === 'Rewards' ? <PortalRewards preview={demo} guests={guests} supportRequests={requests.filter(request => request.topic === 'Missing points')} onOpenSupport={() => onSectionChange('Support')} services={offers} onOpenServices={() => onSectionChange('Services')} /> : null}
    {section === 'Services' ? <div className="grid gap-6 lg:grid-cols-2"><section className="restnest-card p-6"><h2 className="mb-5 text-2xl font-light">Experiences & stay extras</h2>{offers.length === 0 ? <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6"><h3 className="font-medium text-gray-900">No services added yet</h3><p className="mt-2 text-sm leading-6 text-gray-500">Create a service using the form. Saved services remain drafts until you publish them.</p></div> : offers.map(item => <article key={item.id} className="border-b py-4"><div className="flex justify-between gap-3"><h3 className="font-medium">{item.title}</h3><span className="text-xs text-gray-500">{item.active ? 'Published' : 'Draft'}</span></div><p className="my-2 text-sm text-gray-500">{item.description}</p><p className="mb-3 text-sm">{item.price_cents == null ? 'Price on request' : money(item.price_cents / 100, item.currency)}</p><button className={secondary} disabled={busy} onClick={() => void toggleOffer(item)}>{item.active ? 'Unpublish' : 'Publish'}</button></article>)}</section><form className="restnest-card space-y-4 p-6" onSubmit={saveOffer}><h2 className="text-2xl font-light">Add a service</h2><label className="block text-sm">Name<input required maxLength={120} className={field} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label><label className="block text-sm">Description<textarea maxLength={2000} rows={4} className={field} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} /></label><label className="block text-sm">Category<select className={field} value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value })}>{['Concierge', 'Dining', 'Wellness', 'Outdoors', 'Stay extras'].map(value => <option key={value}>{value}</option>)}</select></label><label className="block text-sm">Starting price in CAD (optional)<input type="number" min="0" max="100000" step="0.01" className={field} value={draft.price} onChange={event => setDraft({ ...draft, price: event.target.value })} /></label><label className="block text-sm">Shared area<select className={field} value={draft.area} onChange={event => setDraft({ ...draft, area: event.target.value })}><option value="">All mapped properties</option>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label><button disabled={busy} className="bg-[#344054] px-4 py-2 text-sm text-white">Save draft service</button></form></div> : null}
    {section === 'Support' ? <section ref={requestListTop} className="restnest-card scroll-mt-6 p-6">
      <div className={styles.requestHeading}>
        <div><h2>Guest requests</h2><p>Select a request to read the message and respond.</p></div>
        {requests.length > 0 ? <span>{requests.length} {requests.length === 1 ? 'request' : 'requests'}</span> : null}
      </div>
      {requests.length === 0 ? <p className="text-sm text-gray-500">No requests yet.</p> : <div className={styles.requestList}>{paginatedRequests.map(request => {
        const expanded = expandedRequestId === request.id;
        const statusLabel = request.status.replace('_', ' ');
        const createdAt = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(request.created_at));
        return <article key={request.id} className={styles.requestItem}>
          <button
            type="button"
            className={styles.requestSummary}
            aria-expanded={expanded}
            aria-controls={`request-details-${request.id}`}
            onClick={() => setExpandedRequestId(expanded ? null : request.id)}
          >
            <span className={styles.requestChevron}><ChevronDown aria-hidden="true" /></span>
            <span className={styles.requestIdentity}>
              <strong>{request.topic}</strong>
              <span>{request.guest_email} · Reservation {request.reservation_id}</span>
            </span>
            <span className={styles.requestDate}>{createdAt}</span>
            <span className={`${styles.requestStatus} ${styles[`requestStatus_${request.status}`] ?? ''}`}>{statusLabel}</span>
          </button>
          {expanded ? <div id={`request-details-${request.id}`} className={styles.requestDetails}>
            <div className={styles.requestMessage}>
              <span>Guest message</span>
              <p>{request.message}</p>
            </div>
            <label className="block text-sm">Reply to guest<textarea maxLength={2000} className={field} rows={4} value={responses[request.id] ?? request.reply ?? ''} onChange={event => setResponses({ ...responses, [request.id]: event.target.value })} /></label>
            <div className="flex flex-wrap gap-2"><button className={secondary} disabled={busy} onClick={() => void replyToRequest(request, 'in_progress')}>Save reply / In progress</button><button className={secondary} disabled={busy} onClick={() => void replyToRequest(request, 'resolved')}>Resolve request</button></div>
          </div> : null}
        </article>;
      })}</div>}
      {requests.length > 0 ? <div className={styles.pagination}>
        <p className={styles.paginationSummary}>Showing <strong>{requestStart + 1}–{Math.min(requestStart + requestPageSize, requests.length)}</strong> of <strong>{requests.length}</strong> requests</p>
        <label className={styles.pageSize}>Requests per page<select value={requestPageSize} onChange={event => setRequestPageSize(Number(event.target.value))}>{[10, 25, 50].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
        <nav className={styles.pageControls} aria-label="Request pages"><button type="button" disabled={currentRequestPage === 1} onClick={() => goToRequestPage(currentRequestPage - 1)}>Previous</button>{requestPages.map((page, index) => <span key={page} className={styles.pageItem}>{index > 0 && page - requestPages[index - 1] > 1 ? <span className={styles.ellipsis} aria-hidden="true">…</span> : null}<button type="button" aria-label={`Page ${page}`} aria-current={page === currentRequestPage ? 'page' : undefined} onClick={() => goToRequestPage(page)}>{page}</button></span>)}<button type="button" disabled={currentRequestPage === requestPageCount} onClick={() => goToRequestPage(currentRequestPage + 1)}>Next</button></nav>
      </div> : null}
    </section> : null}
    {section === 'Settings' ? <GuestPortalSettings preview={demo} /> : null}
    {inquiryInvite ? <InquiryInviteDialog reservationId={inquiryInvite.id} guest={inquiryInvite.guest} onClose={() => setInquiryInvite(null)} /> : null}
    {selectedGuest ? <PortalGuestDialog key={selectedGuest.id} guest={selectedGuest} onClose={() => setSelectedGuestId(null)} onOpenBooking={booking => { setSelectedGuestId(null); setSelectedBooking(booking); }} onOpenRewards={() => { setSelectedGuestId(null); onSectionChange('Rewards'); }} /> : null}
    {selectedBooking ? <PortalBookingDialog
      key={selectedBooking.id}
      booking={selectedBooking}
      preview={demo}
      transferPending={!demo && isPendingTransfer(selectedBooking)}
      onClose={() => setSelectedBooking(null)}
      onSave={saveSelectedBooking}
      onRequestTransferResolution={resolution => setTransferAction({ booking: selectedBooking, resolution })}
    /> : null}
    {transferAction ? <TransferConfirmation
      action={transferAction}
      pending={resolvingTransferId !== null}
      onClose={() => setTransferAction(null)}
      onConfirm={dueCents => resolveTransfer(transferAction.booking, transferAction.resolution, dueCents)}
    /> : null}
  </div>;
}
