import { useEffect, useRef } from 'react';
import { Gift, X } from 'lucide-react';
import type { PortalBookingRow } from './PortalBookingDialog';
import styles from './GuestPortalOperations.module.css';

export interface PortalGuestProfile {
  id: string;
  name: string;
  email: string;
  bookings: PortalBookingRow[];
}

const dateLabel = (value: string) => {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-CA', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(date);
};

export function PortalGuestDialog({ guest, onClose, onOpenBooking, onOpenRewards }: {
  guest: PortalGuestProfile;
  onClose: () => void;
  onOpenBooking: (booking: PortalBookingRow) => void;
  onOpenRewards: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    const focused = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => { element?.close(); focused?.focus(); };
  }, []);

  return <dialog ref={dialog} className={styles.bookingDialog} aria-labelledby="portal-guest-title" onCancel={onClose}>
    <header className="flex items-start justify-between gap-4">
      <div>
        <p className="text-xs uppercase tracking-widest text-[#344054]">Guest profile</p>
        <h2 id="portal-guest-title" className="mt-2 font-serif text-3xl">{guest.name}</h2>
        <p className="mt-2 text-sm text-gray-500">{guest.email || 'Email not available'}</p>
      </div>
      <button type="button" aria-label="Close guest profile" onClick={onClose} className="rounded-full p-2 hover:bg-gray-100"><X size={20} aria-hidden="true" /></button>
    </header>

    <button type="button" onClick={onOpenRewards} className="mt-6 flex w-full items-center gap-3 rounded-lg border border-[#dfe5ee] bg-[#f3f4f6] p-4 text-left text-sm font-medium text-[#344054] hover:bg-[#e9ebee]">
      <Gift size={18} aria-hidden="true" />Open rewards workspace
    </button>

    <div className="mt-6 divide-y divide-gray-200">
      {guest.bookings.map(booking => <div key={booking.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
        <div>
          <h3 className="font-serif text-2xl">{booking.home}</h3>
          <p className="mt-1 text-sm text-gray-500">{dateLabel(booking.start)} · {booking.number}</p>
        </div>
        <button type="button" onClick={() => onOpenBooking(booking)} className="rounded-lg border border-[#d0d5dd] px-4 py-2 text-sm hover:bg-[#f3f4f6]" aria-label={`Open booking ${booking.number} for ${guest.name}`}>Open booking</button>
      </div>)}
    </div>
  </dialog>;
}
