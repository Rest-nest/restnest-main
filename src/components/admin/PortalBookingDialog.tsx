import { FormEvent, useEffect, useRef, useState } from 'react';
import { X, CalendarDays } from 'lucide-react';
import type { Booking } from '../../lib/supabase';
import styles from './GuestPortalOperations.module.css';

export interface PortalBookingRow {
  id: string; guestId?: string; number: string; guest: string; email: string; home: string;
  start: string; end: string; adults: number; children: number; total: number;
  currency: string; payment: Booking['payment_status']; status: Booking['status'];
  platform: string; paymentMethod?: string; notes: string; deposit: number; depositPaid: boolean;
}

export function PortalBookingDialog({ booking, preview, onClose, onSave, onResolveTransfer }: {
  booking: PortalBookingRow; preview: boolean; onClose: () => void;
  onResolveTransfer: (resolution: 'received' | 'cancelled') => Promise<void>;
  onSave: (values: Partial<Booking>) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(booking);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    const focused = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => { element?.close(); focused?.focus(); };
  }, []);
  const field = 'mt-2 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#667085]';
  const transferPending = !preview && booking.platform === 'restnest_staging' && booking.paymentMethod === 'etransfer'
    && booking.status === 'tentative' && booking.payment === 'pending';

  async function resolveTransfer(resolution: 'received' | 'cancelled') {
    const prompt = resolution === 'received' ? 'Mark this staging e-transfer as received?' : 'Cancel this staging e-transfer and booking?';
    if (busy || !window.confirm(prompt)) return;
    setBusy(true); setError('');
    try { await onResolveTransfer(resolution); }
    catch { setError('Could not update the e-transfer. Check the booking before retrying.'); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault(); setError('');
    if (transferPending) return;
    if (!draft.start || draft.end <= draft.start) { setError('Checkout must be after check-in.'); return; }
    if (![draft.total, draft.deposit, draft.adults, draft.children].every(Number.isFinite) || draft.total < 0 || draft.deposit < 0 || draft.deposit > draft.total || draft.adults < 1 || draft.children < 0 || !Number.isInteger(draft.adults) || !Number.isInteger(draft.children)) { setError('Check the guest counts and amounts. Deposit cannot exceed the total.'); return; }
    setBusy(true);
    try {
      await onSave({ check_in_date: draft.start, check_out_date: draft.end, guests_adults: draft.adults, guests_children: draft.children, total_price: draft.total, deposit_amount: draft.deposit, deposit_paid: draft.depositPaid, payment_status: draft.payment, status: draft.status, is_cancelled: draft.status === 'cancelled', special_requests: draft.notes });
      onClose();
    } catch { setError('Booking could not be saved. Your changes remain here to retry.'); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className={styles.bookingDialog} aria-labelledby="portal-booking-title" onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}>
    <form onSubmit={save}>
      <header className="flex items-start justify-between gap-4 border-b border-gray-200 pb-5"><div><p className="text-xs uppercase tracking-widest text-[#344054]">{booking.number}</p><h2 id="portal-booking-title" className="mt-2 font-serif text-3xl">Booking details</h2><p className="mt-2 text-sm text-gray-500">{booking.home}</p></div><button aria-label="Close booking details" type="button" disabled={busy} onClick={onClose} className="rounded-full p-2 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#667085]"><X size={20} /></button></header>
      <fieldset disabled={transferPending || busy} className="my-6 grid gap-5 sm:grid-cols-2">
        <label className="text-sm">Guest name<input readOnly className={`${field} bg-gray-50`} value={booking.guest} /></label>
        <label className="text-sm">Guest email<input readOnly className={`${field} bg-gray-50`} value={booking.email} /></label>
        <label className="text-sm">Check-in date<input required type="date" className={field} value={draft.start} onChange={event => setDraft({ ...draft, start: event.target.value })} /></label>
        <label className="text-sm">Checkout date<input required type="date" className={field} value={draft.end} onChange={event => setDraft({ ...draft, end: event.target.value })} /></label>
        <label className="text-sm">Adults<input required type="number" min={1} max={1000} step={1} className={field} value={draft.adults} onChange={event => setDraft({ ...draft, adults: event.target.valueAsNumber })} /></label>
        <label className="text-sm">Children<input required type="number" min={0} max={1000} step={1} className={field} value={draft.children} onChange={event => setDraft({ ...draft, children: event.target.valueAsNumber })} /></label>
        <label className="text-sm">Total ({booking.currency})<input required type="number" min={0} step="0.01" className={field} value={draft.total} onChange={event => setDraft({ ...draft, total: event.target.valueAsNumber })} /></label>
        <label className="text-sm">Deposit ({booking.currency})<input required type="number" min={0} step="0.01" className={field} value={draft.deposit} onChange={event => setDraft({ ...draft, deposit: event.target.valueAsNumber })} /></label>
        <label className="text-sm">Reservation status<select className={field} value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as Booking['status'] })}>{['tentative','confirmed','checked_in','checked_out','cancelled','lost'].map(value => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}</select></label>
        <label className="text-sm">Payment status<select className={field} value={draft.payment} onChange={event => setDraft({ ...draft, payment: event.target.value as Booking['payment_status'] })}>{['pending','partial','paid','refunded'].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={draft.depositPaid} onChange={event => setDraft({ ...draft, depositPaid: event.target.checked })} />Deposit received</label>
        <label className="text-sm sm:col-span-2">Booking notes<textarea maxLength={2000} rows={3} className={field} value={draft.notes} onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label>
      </fieldset>
      <p className="flex gap-2 rounded-lg bg-[#f3f4f6] p-3 text-xs leading-6 text-gray-600"><CalendarDays size={18} className="shrink-0 mt-1" />{preview ? 'Changes affect this preview only.' : 'Updates are saved to the booking record.'} Guest identity is managed in the guest directory.</p>
      {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
      {transferPending ? <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" disabled={busy} className="rounded-lg bg-[#344054] px-5 py-3 text-sm font-semibold text-white" onClick={() => void resolveTransfer('received')}>Confirm e-transfer</button>
        <button type="button" disabled={busy} className="rounded-lg border border-gray-300 px-4 py-3 text-sm" onClick={() => void resolveTransfer('cancelled')}>Cancel transfer</button>
      </div> : <footer className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-3 text-sm">Cancel</button><button disabled={busy} className="rounded-lg bg-[#344054] px-5 py-3 text-sm font-semibold text-white">{busy ? 'Saving…' : 'Save booking'}</button></footer>}
    </form>
  </dialog>;
}
