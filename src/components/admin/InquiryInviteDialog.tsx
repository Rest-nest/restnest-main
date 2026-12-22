import { useEffect, useRef, useState } from 'react';
import { inquiryInviteRequest, type InquiryInvite } from '../../services/hostawayService';
import styles from './GuestPortalOperations.module.css';

export function InquiryInviteDialog({ reservationId, guest, onClose }: {
  reservationId: number;
  guest: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const link = useRef<HTMLInputElement>(null);
  const [invite, setInvite] = useState<InquiryInvite | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => { element?.close(); previousFocus?.focus(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    inquiryInviteRequest(reservationId, undefined, controller.signal).then(setInvite).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load the invitation.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reservationId, retry]);

  async function act(action: 'send' | 'copy') {
    if (!invite || working) return;
    setWorking(true);
    setNotice('');
    setError('');
    try {
      const next = await inquiryInviteRequest(reservationId, { action, email: invite.email, kind: invite.kind });
      setInvite(next);
      if (action === 'copy') {
        try {
          await navigator.clipboard.writeText(next.url);
          setNotice('Guest link copied. The link opens the guest app with the reservation number filled in.');
        } catch {
          setNotice('The link is ready. Select and copy it below.');
          requestAnimationFrame(() => link.current?.select());
        }
      } else setNotice(next.recentlySent ? `An invitation was emailed to ${next.email} in the last five minutes.` : `Invitation emailed to ${next.email}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to complete the invitation.');
    } finally { setWorking(false); }
  }

  const button = 'min-h-11 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium disabled:opacity-50';
  return <dialog ref={dialog} aria-labelledby="inquiry-invite-title" aria-busy={loading || working}
    className={`${styles.centeredDialog} w-[min(32rem,calc(100%-2rem))] rounded-xl p-6 text-gray-900 shadow-xl backdrop:bg-slate-950/50`}
    onCancel={event => { event.preventDefault(); if (!working) onClose(); }}>
    <h2 id="inquiry-invite-title" className="text-xl font-semibold">Invite {guest} to RestNest</h2>
    {loading ? <p role="status" className="mt-4 text-sm">Checking the reservation in Hostaway…</p> : null}
    {invite ? <>
      <p className="mt-3 text-sm text-gray-600">The guest uses their booking email and reservation number to sign in and {invite.kind === 'stay' ? 'view their stay' : 'review their offer'}.</p>
      <dl className="my-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg bg-gray-50 p-4 text-sm">
        <dt>Guest email</dt><dd className="break-all font-medium">{invite.email}</dd>
        <dt>Reservation</dt><dd className="font-medium">{invite.number}</dd>
        <dt>Invitation</dt><dd>{invite.lastSentAt ? `Sent ${new Date(invite.lastSentAt).toLocaleString()}` : invite.active ? 'Link ready to share' : 'Ready to send'}</dd>
      </dl>
      {invite.active ? <label className="block text-sm">Guest link
        <input ref={link} readOnly value={invite.url} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
      </label> : null}
      {!invite.emailEnabled ? <p className="mt-3 text-sm text-gray-600">Email is unavailable. Copy the guest link to share it directly.</p> : null}
    </> : null}
    {notice ? <p role="status" className="mt-3 text-sm text-gray-700">{notice}</p> : null}
    {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
    <div className="mt-5 flex flex-wrap gap-2">
      {invite?.emailEnabled ? <button type="button" className={`${button} bg-slate-800 text-white`} disabled={working} onClick={() => void act('send')}>
        {invite.lastSentAt ? 'Resend invite' : 'Send invite'}
      </button> : null}
      {invite ? <button type="button" className={button} disabled={working} onClick={() => void act('copy')}>Copy guest link</button> : null}
      {!loading && !invite && error ? <button type="button" className={button} onClick={() => { setError(''); setLoading(true); setRetry(value => value + 1); }}>Retry</button> : null}
      <button type="button" className={button} disabled={working} onClick={onClose}>Close</button>
    </div>
  </dialog>;
}
