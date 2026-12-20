import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Award as AwardIcon, ArrowRight, CheckCircle2, Plus, ShieldCheck, X } from 'lucide-react';
import type { PortalGuestProfile } from './PortalGuestDialog';
import styles from './GuestPortalOperations.module.css';
import { supabase } from '../../lib/supabase';
import { POINTS_PER_CAD, REDEEM_POINTS_PER_CAD, STAY_REDEMPTION_PERCENT } from '../../../restnest-nextjs/src/lib/guest-portal/reward-policy';

type Tab = 'Overview' | 'Rules' | 'Transactions' | 'Refunds' | 'Offers' | 'Support' | 'Integration';
type Balance = { id: string; name: string; email: string; available: number; pending: number; reserved: number; member: boolean };
type Award = { id: string; title: string; guestId: string; channel: string; eligibleCad: number; points: number; status: 'awarded' | 'pending' | 'ready' | 'excluded'; reason: string };
type Movement = { actor?: string | null; id: string; reservation?: string | null; guestId: string; points: number; kind: string; note: string; at: string };
type ProgrammeSettings = {
  version: number; earnRate: number; valuePer100: number; stayCap: number; serviceCap: number;
  awardDays: number; launchDate: string; commission: number; commissionBasis: 'before' | 'after';
  channels: Record<'Direct' | 'Airbnb' | 'Vrbo' | 'Agent', boolean>;
  existing: boolean; company: boolean; staff: boolean; owner: boolean; complimentary: boolean; stacking: boolean;
  taxTreatment: Record<'GST' | 'PST' | 'MRDT', 'invoice' | 'discount'>; taxReview: string;
};
type SettingsChange = { at: string; before: ProgrammeSettings; after: ProgrammeSettings; actor: string };
type PreviewState = { balances: Balance[]; awards: Award[]; movements: Movement[]; settings: ProgrammeSettings; settingsHistory: SettingsChange[] };
type Action = { kind: 'adjust' | 'hold'; guestId: string } | null;
type LiveRedemption = { id: string; account_id: string; reservation_id: string; points: number; credit_cents: number; status: string; created_at: string; resolved_at: string | null; resolution_note: string | null; email?: string };

const storageKey = 'restnest:portal-rewards-preview:v1';
const sampleSettings: ProgrammeSettings = {
  version: 1, earnRate: 2, valuePer100: 1, stayCap: 10, serviceCap: 100, awardDays: 7,
  launchDate: '2026-09-01', commission: 0, commissionBasis: 'before',
  channels: { Direct: true, Airbnb: false, Vrbo: false, Agent: false },
  existing: false, company: false, staff: false, owner: false, complimentary: false, stacking: false,
  taxTreatment: { GST: 'invoice', PST: 'invoice', MRDT: 'invoice' }, taxReview: '',
};
const sampleState: PreviewState = {
  balances: [
    { id: 'demo-alexandra', name: 'Alexandra Chen', email: 'alex.chen@example.com', available: 35280, pending: 24000, reserved: 0, member: true },
    { id: 'demo-james', name: 'James Okafor', email: 'james@example.com', available: 0, pending: 0, reserved: 0, member: false },
  ],
  awards: [
    { id: 'DEMO-20000', title: 'Completed Okanagan stay', guestId: 'demo-alexandra', channel: 'Direct', eligibleCad: 20000, points: 40000, status: 'awarded', reason: 'Awarded at historical rate' },
    { id: 'DEMO-UPCOMING', title: 'Upcoming Whistler stay', guestId: 'demo-alexandra', channel: 'Direct', eligibleCad: 12000, points: 24000, status: 'pending', reason: 'Pending completion and payment' },
    { id: 'DEMO-HISTORY', title: 'Pre-launch booking', guestId: 'demo-alexandra', channel: 'Direct', eligibleCad: 20000, points: 0, status: 'excluded', reason: 'Booked before programme launch' },
    { id: 'DEMO-AIRBNB', title: 'Airbnb stay', guestId: 'demo-james', channel: 'Airbnb', eligibleCad: 20000, points: 0, status: 'excluded', reason: 'Guest has not joined rewards' },
    { id: 'ORDER-MASSAGE', title: 'In-home massage', guestId: 'demo-alexandra', channel: 'Direct', eligibleCad: 0, points: 0, status: 'excluded', reason: 'Services are excluded; accommodation cost only' },
    { id: 'ORDER-CHEF', title: 'Private chef evening', guestId: 'demo-alexandra', channel: 'Direct', eligibleCad: 0, points: 0, status: 'excluded', reason: 'Cancelled purchase' },
  ],
  movements: [
    { id: 'sample-award-stay', guestId: 'demo-alexandra', points: 40000, kind: 'Award', note: 'Completed Okanagan stay', at: '2026-07-20' },
    { id: 'sample-award-massage', guestId: 'demo-alexandra', points: 80, kind: 'Award', note: 'In-home massage', at: '2026-07-21' },
    { id: 'sample-redemption', guestId: 'demo-alexandra', points: -4800, kind: 'Redemption', note: 'Earlier reward redemption', at: '2026-08-01' },
  ],
  settings: sampleSettings,
  settingsHistory: [],
};
const points = (value: number) => new Intl.NumberFormat('en-CA').format(value);
const cad = (value: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(value);
const secondary = 'rounded-lg border border-[#d0d5dd] px-4 py-2 text-sm hover:bg-[#f3f4f6] disabled:cursor-not-allowed disabled:opacity-50';
const primary = 'rounded-lg bg-[#344054] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50';


const fieldClass = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';
const movementLabels: Record<string, string> = { earn: 'Earned', redeem: 'Redeemed', adjustment: 'Adjustment', refund: 'Refund' };
const creditLabels: Record<string, string> = { requested: 'Awaiting review', applied: 'Applied', cancelled: 'Cancelled' };
const formatDate = (value: string) => new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'America/Vancouver' }).format(new Date(value.length === 10 ? value + 'T12:00:00Z' : value));

function RewardPage<T>({ rows, children }: { rows: T[]; children: (visible: T[]) => ReactNode }) {
  const [page, setPage] = useState(1);
  const size = 8;
  const last = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, last);
  return <>
    {children(rows.slice((current - 1) * size, current * size))}
    {last > 1 && <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t pt-4 text-sm">
      <span aria-live="polite">Page {current} of {last}</span>
      <button type="button" className={secondary} disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
      <button type="button" className={secondary} disabled={current === last} onClick={() => setPage(current + 1)}>Next</button>
    </div>}
  </>;
}

function RewardFacts({ items }: { items: Array<[string, string]> }) {
  return <dl className="mt-4 divide-y divide-gray-200 rounded-lg border border-gray-200">
    {items.map(([label, value]) => <div key={label} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[1fr_2fr] sm:gap-4">
      <dt className="font-medium">{label}</dt><dd className="text-gray-600">{value}</dd>
    </div>)}
  </dl>;
}

function loadPreview(): PreviewState {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved && Array.isArray(saved.balances) && Array.isArray(saved.awards) && Array.isArray(saved.movements)) return { ...saved, settings: saved.settings || sampleSettings, settingsHistory: Array.isArray(saved.settingsHistory) ? saved.settingsHistory : [] };
  } catch { /* A malformed browser preview starts from the supplied sample. */ }
  return sampleState;
}

function downloadCsv(name: string, headings: string[], rows: Array<Array<string | number>>) {
  const cell = (value: string | number) => {
    if (typeof value === 'number') return String(value);
    const safe = value.replace(/^[=+\-@\t\r]/, "'$&");
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const body = [headings, ...rows].map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', body], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RewardModal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const focused = document.activeElement as HTMLElement | null;
    element?.showModal();
    return () => { element?.close(); focused?.focus(); };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={event => { event.preventDefault(); onClose(); }}
      className={`${styles.centeredDialog} w-[calc(100%-2rem)] max-w-md rounded-xl border border-[#d0d5dd] bg-white p-6 shadow-2xl backdrop:bg-gray-950/50`}
    >
      {children}
    </dialog>
  );
}

function AddPointsDialog({ member, onClose, onAdded }: {
  member: Balance;
  onClose: () => void;
  onAdded: (amount: number) => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const [category, setCategory] = useState('');
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (review || saved) heading.current?.focus();
    else input.current?.focus();
  }, [review, saved]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const submitting = useRef(false);
  const value = Number(amount);
  const validAmount = /^[0-9]+$/.test(amount) && value >= 1 && value <= 1000000;
  const valid = validAmount && !!reason.trim();
  const title = saved ? 'Points added' : review ? 'Review points' : 'Add points';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || saved || !valid) return;
    if (!review) { setReview(true); return; }
    submitting.current = true;
    setBusy(true);
    setFailure('');
    try {
      const { data, error } = await supabase.rpc('add_guest_reward_points', {
        target_account: member.id, amount: value, reason: reason.trim(), request_id: requestId,
      });
      if (error?.code === '42501') return setFailure('Only administrators can add points.');
      if (error?.code === 'P0002') return setFailure('This wallet is unavailable. Refresh Rewards.');
      if (error || !data) throw new Error();
      setSaved(true);
      onAdded(value);
    } catch {
      setFailure('Could not confirm this credit. Retry here safely, or check Transactions before starting a new credit.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <RewardModal label={title} onClose={() => { if (!submitting.current) onClose(); }}>
    <form onSubmit={submit} className={styles.pointsForm} aria-busy={busy}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className={styles.rewardsLabel}>
            {saved ? <CheckCircle2 size={18} aria-hidden /> : <AwardIcon size={18} aria-hidden />}
            RestNest Rewards
          </div>
          <h3 ref={heading} tabIndex={-1} className="outline-none">{title}</h3>
        </div>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Close"
          className="grid h-10 w-10 place-items-center rounded-full text-gray-600 hover:bg-gray-100"><X size={18} /></button>
      </header>
      <div className="break-words text-sm">
        <strong>{member.name}</strong>
        {member.name !== member.email && <p className="mt-1 text-gray-600">{member.email}</p>}
      </div>
      {saved ? <p role="status" className={styles.creditSuccess}>
        <strong>+{points(value)} points</strong>
        Recorded in Transactions and visible when the guest refreshes Rewards.
      </p> : <dl className={styles.balanceSummary} aria-live="polite" aria-atomic="true">
        <div><dt>Available</dt><dd>{points(member.available)}</dd></div>
        <ArrowRight size={18} aria-hidden />
        <div><dt>After credit</dt><dd>{points(member.available + (validAmount ? value : 0))}</dd></div>
      </dl>}
      {review ? <div className="text-sm">
        <strong>Reason shown to guest</strong>
        <p className="mt-1 whitespace-pre-wrap break-words text-gray-700">{reason.trim()}</p>
      </div> : <>
        <div>
          <label htmlFor="credit-amount">Points to add</label>
          <input id="credit-amount" ref={input} required inputMode="numeric" maxLength={7}
            placeholder="Enter points" aria-describedby="credit-hint" aria-invalid={!!amount && !validAmount}
            value={amount} onChange={event => setAmount(event.target.value)} />
          <small id="credit-hint" className={amount && !validAmount ? 'text-red-700' : 'text-gray-600'}>
            Enter a whole number from 1 to 1,000,000.
          </small>
        </div>
        <div>
          <label htmlFor="credit-reason">Reason</label>
          <select id="credit-reason" required value={category} onChange={event => {
            const choice = event.target.value;
            setCategory(choice);
            setReason(choice === 'Other' ? '' : choice);
          }}>
            <option disabled value="">Select a reason</option>
            {['Goodwill', 'Compensation', 'Promotional bonus', 'Other'].map(choice =>
              <option key={choice}>{choice}</option>)}
          </select>
          {category && <textarea required aria-label="Reason shown to guest" aria-describedby="credit-visibility"
            placeholder="Enter a reason" rows={2} maxLength={200} value={reason}
            onChange={event => setReason(event.target.value)} />}
          <small id="credit-visibility" className="flex justify-between gap-2 text-gray-600">
            The guest will see this reason.{category && <span>{reason.length}/200</span>}
          </small>
        </div>
      </>}
      {failure && <p role="alert" className="text-sm text-red-700">{failure}</p>}
      <footer>
        {saved ? <button type="button" className={styles.creditButton} onClick={onClose}>Done</button> : <>
          <button type="button" className={secondary} disabled={busy}
            onClick={review && !failure ? () => setReview(false) : onClose}>
            {review && !failure ? 'Edit' : 'Cancel'}
          </button>
          <button type="submit" disabled={!valid || busy} className={styles.creditButton}>
            {busy ? 'Saving...' : !review ? 'Review' : failure ? 'Retry' : `Add ${points(value)} points`}
            {!review && <ArrowRight size={16} aria-hidden />}
          </button>
        </>}
      </footer>
    </form>
  </RewardModal>;
}

function ProgrammeRules({ preview, draft, onChange, onSave }: {
  preview: boolean; draft: ProgrammeSettings; onChange: (next: ProgrammeSettings) => void; onSave: (event: FormEvent) => void;
}) {
  const field = 'mt-2 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#667085]';
  const numeric: Array<{ key: 'earnRate' | 'valuePer100' | 'stayCap' | 'serviceCap' | 'awardDays' | 'commission'; label: string; min: number; max: number; step: string }> = [
    { key: 'earnRate', label: 'Points per CAD $1', min: 0.01, max: 100, step: '0.01' },
    { key: 'valuePer100', label: 'CAD value of 100 new points', min: 0.01, max: 100, step: '0.01' },
    { key: 'stayCap', label: 'Stay redemption cap (%)', min: 0, max: 100, step: '0.01' },
    { key: 'serviceCap', label: 'Service redemption cap (%)', min: 0, max: 100, step: '0.01' },
    { key: 'awardDays', label: 'Award processing maximum days (0–7)', min: 0, max: 7, step: '1' },
    { key: 'commission', label: 'Default commission (%)', min: 0, max: 100, step: '0.01' },
  ];
  const bookingRules: Array<{ key: 'existing' | 'company' | 'staff' | 'owner' | 'complimentary' | 'stacking'; label: string }> = [
    { key: 'existing', label: 'Allow existing pre-launch reservations on new imports (no automatic backfill)' },
    { key: 'company', label: 'Company bookings' }, { key: 'staff', label: 'Staff stays' },
    { key: 'owner', label: 'Owner stays' }, { key: 'complimentary', label: 'Complimentary stays (only positive eligible spending earns)' },
    { key: 'stacking', label: 'Allow points with accommodation discounts' },
  ];
  return <div className="space-y-5">
    <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Programme settings</h3><p className="mt-2 text-sm leading-6 text-gray-600">{preview ? 'Configure the rules for this browser preview.' : 'Current earning and redemption rules for guest bookings.'}</p>
      {preview ? <form className="mt-6 space-y-6" onSubmit={onSave}>
        <div className="grid gap-5 sm:grid-cols-2">{numeric.map(item => <label key={item.key} className="text-sm">{item.label}<input required className={field} type="number" min={item.min} max={item.max} step={item.step} value={draft[item.key]} onChange={event => onChange({ ...draft, [item.key]: event.target.value === '' ? NaN : Number(event.target.value) })} /></label>)}
          <label className="text-sm">Programme launch date<input required type="date" className={field} value={draft.launchDate} onChange={event => onChange({ ...draft, launchDate: event.target.value })} /></label>
          <label className="text-sm">Commission calculated<select className={field} value={draft.commissionBasis} onChange={event => onChange({ ...draft, commissionBasis: event.target.value as ProgrammeSettings['commissionBasis'] })}><option value="before">Before points redemption</option><option value="after">After points redemption</option></select></label>
        </div>
        <fieldset><legend className="mb-3 font-serif text-xl">Eligible booking channels</legend><div className="grid gap-3 sm:grid-cols-2">{(Object.keys(draft.channels) as Array<keyof ProgrammeSettings['channels']>).map(channel => <label key={channel} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.channels[channel]} onChange={event => onChange({ ...draft, channels: { ...draft.channels, [channel]: event.target.checked } })} />{channel}</label>)}</div></fieldset>
        <fieldset><legend className="mb-3 font-serif text-xl">Special booking rules</legend><div className="grid gap-3 sm:grid-cols-2">{bookingRules.map(rule => <label key={rule.key} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft[rule.key]} onChange={event => onChange({ ...draft, [rule.key]: event.target.checked })} />{rule.label}</label>)}</div></fieldset>
        <fieldset><legend className="mb-3 font-serif text-xl">Tax handling · accountant review</legend><div className="grid gap-5 sm:grid-cols-3">{(['GST', 'PST', 'MRDT'] as const).map(tax => <label key={tax} className="text-sm">{tax} treatment<select className={field} value={draft.taxTreatment[tax]} onChange={event => onChange({ ...draft, taxTreatment: { ...draft.taxTreatment, [tax]: event.target.value as 'invoice' | 'discount' } })}><option value="invoice">Keep approved invoice amount unchanged</option><option value="discount">Reduction after points · accountant approval required</option></select></label>)}</div><label className="mt-5 block text-sm">Accountant approval reference / status<input maxLength={200} className={field} value={draft.taxReview} onChange={event => onChange({ ...draft, taxReview: event.target.value })} /></label><p className="mt-4 text-sm leading-6 text-gray-600">Taxes, cleaning and deposits do not earn points or accept redemption. Live tax mapping needs approval. Redemption starts at 100 points in multiples of 100. Points have no expiry or inactivity fee in this preview.</p></fieldset>
        <button className={primary}>Save prospective settings</button>
      </form> : <RewardFacts items={[
        ['Earning rate', `${POINTS_PER_CAD} points per CAD $1 of eligible accommodation`],
        ['Award timing', 'After checkout and full payment have been verified'],
        ['Redemption value', `${REDEEM_POINTS_PER_CAD} points = CAD $1`],
        ['Redemption increments', `Minimum ${REDEEM_POINTS_PER_CAD} points, in multiples of ${REDEEM_POINTS_PER_CAD}`],
        ['Stay redemption limit', `Up to ${STAY_REDEMPTION_PERCENT}% of eligible accommodation, subject to the outstanding balance`],
        ['Excluded costs', 'Taxes, cleaning, deposits and other non-accommodation charges'],
      ]} />}
    </section>
    <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Legal launch checklist</h3><p className="mt-3 text-sm"><strong>Terms status: Draft · approval required</strong></p><p className="mt-3 max-w-3xl text-sm leading-7 text-gray-600">Review point classification, provincial rules, account and programme closure, notice of changes, preservation of earned value, privacy retention and contact details. Tax treatment and funding agreements require approval before live use. This preview cannot mark terms as legally approved.</p></section>
  </div>;
}

export function PortalRewards({ preview, guests, supportRequests, onOpenSupport, onOpenServices, services }: {
  preview: boolean;
  guests: PortalGuestProfile[];
  supportRequests: Array<{ id: string; guest_email: string; message: string; status: string; reply: string | null }>;
  onOpenSupport: () => void;
  onOpenServices: () => void;
  services: Array<{ id: string; title: string; category: string; active: boolean }>;
}) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [state, setState] = useState<PreviewState>(loadPreview);
  const [settingsDraft, setSettingsDraft] = useState<ProgrammeSettings>(() => loadPreview().settings);
  const [transactionSearch, setTransactionSearch] = useState('');
  const [transactionKind, setTransactionKind] = useState('');
  const [supportStatus, setSupportStatus] = useState('open');
  const [creditStatus, setCreditStatus] = useState('requested');
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [creditAction, setCreditAction] = useState<{ item: LiveRedemption; resolution: 'applied' | 'cancelled' } | null>(null);
  const [resolving, setResolving] = useState(false);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<Action>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [inspected, setInspected] = useState<Award | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [liveRedemptions, setLiveRedemptions] = useState<LiveRedemption[]>([]);
  const [recipient, setRecipient] = useState<Balance | null>(null);
  const [liveBalances, setLiveBalances] = useState<Balance[]>([]);
  const [liveMovements, setLiveMovements] = useState<Movement[]>([]);
  const [liveLoading, setLiveLoading] = useState(!preview);
  useEffect(() => { if (!preview) return; try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Browser storage is optional. */ } }, [state, preview]);
  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    setLiveLoading(true);
    setLoadError(false);
    const creditColumns = 'id,account_id,reservation_id,points,credit_cents,status,created_at,resolved_at,resolution_note';
    Promise.all([
      supabase.from('guest_reward_redemptions').select(creditColumns).eq('status', 'requested').order('created_at', { ascending: false }).order('id'),
      supabase.from('guest_reward_redemptions').select(creditColumns).neq('status', 'requested').order('resolved_at', { ascending: false }).order('id').limit(100),
      supabase.from('guest_accounts').select('id,email'),
      supabase.from('guest_reward_wallets').select('account_id,balance,reserved'),
      supabase.from('guest_reward_entries').select('id,account_id,points,kind,description,created_at,reservation_id,awarded_by').order('created_at', { ascending: false }).limit(200),
    ]).then(([pendingCredits, resolvedCredits, accounts, wallets, entries]) => {
      if (pendingCredits.error) throw pendingCredits.error;
      if (resolvedCredits.error) throw resolvedCredits.error;
      if (accounts.error) throw accounts.error;
      if (wallets.error) throw wallets.error;
      if (entries.error) throw entries.error;
      const emails = new Map((accounts.data || []).map(account => [account.id, account.email]));
      const names = new Map(guests.filter(guest => guest.email).map(guest => [guest.email.toLowerCase(), guest.name]));
      if (!cancelled) {
        const credits = new Map(pendingCredits.data.map(item => [item.id, item]));
        for (const item of resolvedCredits.data) credits.set(item.id, item);
        setLiveRedemptions(Array.from(credits.values(), item => ({ ...item, email: emails.get(item.account_id) })));
        setLiveBalances((wallets.data || []).map(wallet => {
          const email = emails.get(wallet.account_id) || '';
          return { id: wallet.account_id, email, name: names.get(email.toLowerCase()) || email || 'Guest', available: Number(wallet.balance), pending: 0, reserved: Number(wallet.reserved), member: true };
        }));
        setLiveMovements((entries.data || []).map(entry => ({ id: entry.id, actor: entry.awarded_by, reservation: entry.reservation_id, guestId: emails.get(entry.account_id) || entry.account_id, points: Number(entry.points), kind: entry.kind, note: entry.description, at: entry.created_at })));
      }
    }).catch(() => { if (!cancelled) setLoadError(true); })
      .finally(() => { if (!cancelled) setLiveLoading(false); });
    return () => { cancelled = true; };
  }, [preview, guests, refresh]);

  async function resolveRedemption(item: LiveRedemption, resolution: 'applied' | 'cancelled') {
    setError('');
    setNotice('');
    setResolving(true);
    const note = resolution === 'applied'
      ? `Staff confirmed an accommodation credit for booking #${item.reservation_id}`
      : 'Points request cancelled by staff';
    try {
      const { error: resolveError } = await supabase.rpc('resolve_guest_reward_redemption', { redemption_id: item.id, resolution, note });
      if (resolveError) throw resolveError;
      const { data, error: statusError } = await supabase.from('guest_reward_redemptions').select('status').eq('id', item.id).single();
      setCreditAction(null);
      setLiveLoading(true);
      setRefresh(value => value + 1);
      setNotice(!statusError && data.status === resolution
        ? resolution === 'applied' ? 'Points credit marked as applied.' : 'Reserved points returned to the guest.'
        : 'Rewards records are refreshing. Check the request status before taking further action.');
    } catch {
      setError('Could not confirm the request status. Refresh the list before trying again.');
    } finally {
      setResolving(false);
    }
  }

  const members = preview ? state.balances : liveBalances;
  const visibleMembers = members.filter(member => `${member.name} ${member.email}`.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim()));
  const movements = preview ? state.movements : liveMovements;
  const filteredMovements = movements.filter(item => (!transactionKind || item.kind === transactionKind)
    && `${item.guestId} ${item.note} ${item.reservation || ''}`.toLowerCase().includes(transactionSearch.trim().toLowerCase()));
  const visibleCredits = liveRedemptions.filter(item => !creditStatus || item.status === creditStatus);
  const openSupport = supportRequests.filter(request => request.status !== 'resolved');
  const resolvedSupport = supportRequests.filter(request => request.status === 'resolved');
  const visibleSupport = supportStatus === 'open' ? openSupport : resolvedSupport;
  const outstanding = members.reduce((sum, member) => sum + member.available + member.reserved, 0);
  const pending = members.reduce((sum, member) => sum + member.pending, 0);

  function commitAction(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!action) return;
    const value = Number(amount);
    const member = state.balances.find(item => item.id === action.guestId);
    if (!member || !Number.isSafeInteger(value) || !value || Math.abs(value) > 1000000 || !reason.trim()) { setError('Enter whole points and a reason.'); return; }
    if (action.kind === 'hold' && value <= 0) { setError('A hold must be greater than zero.'); return; }
    if (member.available < (action.kind === 'hold' ? value : -value)) { setError('This exceeds the available points.'); return; }
    setState(previous => ({
      ...previous,
      balances: previous.balances.map(item => item.id === action.guestId ? { ...item, available: item.available + (action.kind === 'hold' ? -value : value), reserved: item.reserved + (action.kind === 'hold' ? value : 0) } : item),
      movements: [{ id: crypto.randomUUID(), guestId: action.guestId, points: action.kind === 'hold' ? -value : value, kind: action.kind === 'hold' ? 'Hold' : 'Adjustment', note: reason.trim(), at: new Date().toISOString().slice(0, 10) }, ...previous.movements],
    }));
    setAction(null); setAmount(''); setReason(''); setNotice('Saved in this browser preview.');
  }

  function replayAward(award: Award) {
    setError('');
    if (award.status === 'awarded') { setNotice('Already awarded. Replay created no additional points.'); return; }
    if (award.status === 'excluded') { setNotice(award.reason); return; }
    if (award.status === 'pending') { setNotice('Awaiting completed stay and payment.'); return; }
    setState(previous => {
      const current = previous.awards.find(item => item.id === award.id);
      if (!current || current.status !== 'ready') return previous;
      return {
        ...previous,
        awards: previous.awards.map(item => item.id === award.id ? { ...item, status: 'awarded', reason: 'Awarded once in the browser preview' } : item),
        balances: previous.balances.map(item => item.id === award.guestId ? { ...item, available: item.available + award.points, pending: Math.max(0, item.pending - award.points) } : item),
        movements: [{ id: crypto.randomUUID(), guestId: award.guestId, points: award.points, kind: 'Award', note: award.title, at: new Date().toISOString().slice(0, 10) }, ...previous.movements],
      };
    });
    setNotice('Award recorded once in the browser preview.');
  }

  function releaseHold(member: Balance) {
    if (member.reserved <= 0) return;
    setState(previous => ({
      ...previous,
      balances: previous.balances.map(item => item.id === member.id ? { ...item, available: item.available + item.reserved, reserved: 0 } : item),
      movements: [{ id: crypto.randomUUID(), guestId: member.id, points: member.reserved, kind: 'Hold released', note: 'Reserved points returned to available balance', at: new Date().toISOString().slice(0, 10) }, ...previous.movements],
    }));
    setNotice('Hold released in this browser preview.');
  }

  function saveSettings(event: FormEvent) {
    event.preventDefault(); setError('');
    const draft = settingsDraft;
    const valid = [draft.earnRate, draft.valuePer100, draft.stayCap, draft.serviceCap, draft.awardDays, draft.commission].every(Number.isFinite)
      && draft.earnRate >= 0.01 && draft.earnRate <= 100
      && draft.valuePer100 >= 0.01 && draft.valuePer100 <= 100
      && draft.stayCap >= 0 && draft.stayCap <= 100 && draft.serviceCap >= 0 && draft.serviceCap <= 100
      && Number.isInteger(draft.awardDays) && draft.awardDays >= 0 && draft.awardDays <= 7
      && draft.commission >= 0 && draft.commission <= 100
      && /^\d{4}-\d{2}-\d{2}$/.test(draft.launchDate);
    if (!valid) { setError('Review the rates, caps, commission, processing days and launch date.'); return; }
    const after = { ...draft, version: state.settings.version + 1 };
    setState(previous => ({ ...previous, settings: after, settingsHistory: [{ at: new Date().toISOString(), before: previous.settings, after, actor: 'Local preview staff' }, ...previous.settingsHistory] }));
    setSettingsDraft(after); setNotice('Prospective settings saved in this browser. Existing awards and balances were not recalculated.');
  }

  return <section className="flex flex-col gap-6" aria-label="Rewards administration">
    <nav className="flex flex-wrap gap-2" aria-label="Rewards admin sections">{(['Overview', 'Rules', 'Transactions', 'Refunds', 'Offers', 'Support', 'Integration'] as Tab[]).map(value => <button type="button" key={value} aria-current={tab === value ? 'page' : undefined} onClick={() => { setTab(value); setNotice(''); setError(''); }} className={tab === value ? primary : secondary}>{value}</button>)}</nav>
    {preview && <p className="rounded-lg bg-gray-100 p-3 text-sm">Browser preview · Changes here use sample rewards records.</p>}
    {!preview && liveLoading && <p role="status" className="text-sm text-gray-600">Refreshing rewards records…</p>}
    {!preview && loadError && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 p-3 text-sm">
      <p role="alert" className="text-red-700">Could not load rewards records.</p>
      <button type="button" className={secondary} onClick={() => setRefresh(value => value + 1)}>Retry</button>
    </div>}
    {notice ? <p role="status" className="rounded-lg bg-[#f3f4f6] p-3 text-sm">{notice}</p> : null}
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}

    {tab === 'Overview' ? <>
      {(!preview && (liveLoading || loadError)) ? null : <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
        ['Outstanding points', points(outstanding)], ['Estimated redemption cost', cad(preview ? outstanding * state.settings.valuePer100 / 100 : outstanding / REDEEM_POINTS_PER_CAD)],
        preview ? ['Pending awards', points(pending)] : ['Reserved points', points(members.reduce((sum, member) => sum + member.reserved, 0))], ['Open support', points(openSupport.length)],
      ].map(([label, value]) => <article key={label} className="restnest-card p-6"><p className="text-sm text-gray-500">{label}</p><strong className="mt-3 block font-serif text-3xl font-normal">{value}</strong></article>)}</div>
      <section className="restnest-card p-6"><label className="block max-w-md text-sm">Search guests<input type="search" className="mt-2 w-full rounded-lg border border-gray-300 p-3" placeholder="Name or email" value={search} onChange={event => setSearch(event.target.value)} /></label><RewardPage key={search} rows={visibleMembers}>{page => <div className="mt-5 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-gray-50 [&_th]:p-3"><tr><th scope="col">Guest</th><th scope="col">Balance</th><th scope="col">Membership</th><th scope="col">Actions</th></tr></thead><tbody>{page.map(member => <tr key={member.id} className="border-b [&>td]:px-3 [&>td]:py-4"><td><strong>{member.name}</strong><p className="mt-1 text-xs text-gray-500">{member.email || 'Email unavailable'}</p></td><td>{points(member.available)} available<br />{preview && <>{points(member.pending)} pending<br /></>}{points(member.reserved)} reserved</td><td>{member.member ? 'Verified rewards account' : 'Not enrolled'}</td><td>{preview ? <div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={() => { setAction({ kind: 'adjust', guestId: member.id }); setAmount(''); setReason(''); }}>Adjust points</button><button type="button" className={secondary} onClick={() => { setAction({ kind: 'hold', guestId: member.id }); setAmount(''); setReason(''); }}>Add hold</button>{member.reserved > 0 ? <button type="button" className={secondary} onClick={() => releaseHold(member)}>Release hold</button> : null}</div> : <div className="flex flex-wrap gap-2">
          {member.email && <button type="button" className={styles.creditButton} onClick={() => {
            setNotice(''); setError(''); setRecipient(member);
          }}><Plus size={15} aria-hidden />Add points</button>}
          {member.reserved > 0 && <button type="button" className={secondary} onClick={() => { setCreditStatus('requested'); setTab('Refunds'); }}>Review points credits</button>}
        </div>}</td></tr>)}</tbody></table></div>}</RewardPage>{visibleMembers.length === 0 ? <p className="mt-4 text-sm text-gray-500">No rewards accounts match this search.</p> : null}</section></>}
      <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Booking awards</h3><p className="mt-2 text-sm text-gray-500">Only eligible accommodation cost earns points after the stay is completed. Taxes, fees and services are excluded. Replaying an awarded record does not add points again.</p>{preview ? <div className="mt-4 divide-y divide-gray-200">{state.awards.map(award => <article key={award.id} className="flex flex-wrap items-center justify-between gap-4 py-5"><div><h4 className="font-medium">{award.title} · {award.id}</h4><p className="mt-1 text-sm text-gray-600">{award.channel} · {cad(award.eligibleCad)} eligible · {points(award.points)} points</p><p className="mt-1 text-xs text-gray-500">{award.reason}</p></div><div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={() => setInspected(award)}>Inspect / preview</button><button type="button" className={secondary} onClick={() => replayAward(award)}>Replay sync</button>{award.status === 'pending' ? <button type="button" className={primary} onClick={() => { setState(previous => ({ ...previous, awards: previous.awards.map(item => item.id === award.id ? { ...item, status: 'ready', reason: 'Completion simulated in this browser' } : item) })); setNotice('Ready for a single replay in this browser preview.'); }}>Simulate completed stay</button> : null}</div></article>)}</div> : <button type="button" className={`${secondary} mt-4`} onClick={() => { setTransactionSearch(''); setTransactionKind('earn'); setTab('Transactions'); }}>View posted awards</button>}</section>
    </> : null}

    {tab === 'Rules' ? <ProgrammeRules preview={preview} draft={settingsDraft} onChange={setSettingsDraft} onSave={saveSettings} /> : null}
    {tab === 'Transactions' && <div className="space-y-5">
      <section className="restnest-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-serif text-2xl">Points transaction ledger</h3>
            <p className="mt-2 text-sm text-gray-600">{preview ? 'Browse sample account activity.' : 'Browse the 200 most recent ledger entries.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={!filteredMovements.length || (!preview && (liveLoading || loadError))}
              onClick={() => downloadCsv(preview ? 'restnest-preview-points-transactions.csv' : 'restnest-points-transactions.csv', ['Date', 'Guest', 'Booking', 'Type', 'Points', 'Reason'], filteredMovements.map(item => [item.at, item.guestId, item.reservation || '', item.kind, item.points, item.note]))}>Export filtered transactions CSV</button>
            <button type="button" className={secondary} disabled={!members.length || (!preview && (liveLoading || loadError))}
              onClick={() => downloadCsv(
                preview ? 'restnest-preview-points-balances.csv' : 'restnest-points-balances.csv',
                ['Guest ID', 'Name', 'Email', 'Available', ...(preview ? ['Pending'] : []), 'Reserved'],
                members.map(item => [item.id, item.name, item.email, item.available, ...(preview ? [item.pending] : []), item.reserved])
              )}>Export balances CSV</button>
          </div>
        </div>
        <div className="my-5 flex flex-wrap gap-4">
          <label className="grid min-w-0 flex-1 gap-2 text-sm">Search transactions
            <input className={fieldClass} type="search" placeholder="Guest, reference or reason" value={transactionSearch} onChange={event => setTransactionSearch(event.target.value)} />
          </label>
          <label className="grid gap-2 text-sm">Transaction type
            <select className={fieldClass} value={transactionKind} onChange={event => setTransactionKind(event.target.value)}>
              <option value="">All types</option>
              {(preview ? Array.from(new Set(movements.map(item => item.kind))) : Object.keys(movementLabels)).map(kind =>
                <option key={kind} value={kind}>{movementLabels[kind] || kind}</option>
              )}
            </select>
          </label>
        </div>
        {(preview || (!liveLoading && !loadError)) && <RewardPage key={JSON.stringify([transactionSearch, transactionKind])} rows={filteredMovements}>{page =>
          page.length ? <div className="divide-y rounded-lg border border-gray-200">{page.map(item => <details key={item.id} className="px-4 py-3 text-sm">
            <summary className="cursor-pointer rounded-sm">
              <span className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <strong>{movementLabels[item.kind] || item.kind}</strong>
                <span className="font-medium tabular-nums">{item.points > 0 ? '+' : ''}{points(item.points)} pts</span>
                <span className="text-gray-600">{formatDate(item.at)}</span>
                <span className="break-all text-gray-600">{item.guestId}</span>
              </span>
            </summary>
            <RewardFacts items={[['Reason', item.note], ...(item.actor ? [['Added by (admin ID)', item.actor] as [string, string]] : []), ...(item.reservation ? [['Booking', item.reservation] as [string, string]] : []), ['Transaction ID', item.id]]} />
          </details>)}</div> : <p className="py-4 text-sm text-gray-600">No transactions match these filters.</p>
        }</RewardPage>}
      </section>
      {preview && <section className="restnest-card p-6">
        <h3 className="font-serif text-2xl">Preview settings history</h3>
        {state.settingsHistory.length ? <RewardPage rows={state.settingsHistory}>{page =>
          <div className="mt-4 space-y-3">{page.map(change => <details key={change.after.version} className="rounded-lg border border-gray-200 p-4 text-sm">
            <summary className="cursor-pointer">Version {change.after.version} · {change.actor} · {formatDate(change.at)}</summary>
            <pre className="mt-3 whitespace-pre-wrap break-all text-xs">{JSON.stringify({ before: change.before, after: change.after }, null, 2)}</pre>
          </details>)}</div>
        }</RewardPage> : <p className="mt-3 text-sm text-gray-600">No settings changes recorded.</p>}
      </section>}
    </div>}

    {tab === 'Refunds' && <section className="restnest-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="font-serif text-2xl">Points credit requests</h3>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">Review accommodation credits and release reserved points when a request is cancelled. Record the accommodation credit for the booking before marking a request applied.</p>
        </div>
        {!preview && <label className="grid gap-2 text-sm">Request status
          <select className={fieldClass} value={creditStatus} onChange={event => setCreditStatus(event.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(creditLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
      </div>
      {preview ? <p className="mt-5 text-sm text-gray-600">No credit requests in this browser preview.</p> : !liveLoading && !loadError &&
        <RewardPage key={creditStatus} rows={visibleCredits}>{page => <div className="mt-4 divide-y divide-gray-200">
          {page.length ? page.map(item => <article key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4 text-sm">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="break-all">{item.email || 'Guest'}</strong>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{creditLabels[item.status] || item.status}</span>
              </div>
              <p className="text-gray-600">Booking #{item.reservation_id} · Requested {formatDate(item.created_at)}</p>
              <p className="font-medium">{points(item.points)} points · {cad(item.credit_cents / 100)} credit</p>
              {item.resolved_at && <p className="text-xs text-gray-600">Resolved {formatDate(item.resolved_at)}{item.resolution_note ? ` · ${item.resolution_note}` : ''}</p>}
            </div>
            {item.status === 'requested' && <div className="flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={() => { setError(''); setCreditAction({ item, resolution: 'applied' }); }}>Mark applied</button>
              <button type="button" className={secondary} onClick={() => { setError(''); setCreditAction({ item, resolution: 'cancelled' }); }}>Cancel request</button>
            </div>}
          </article>) : <p className="py-4 text-sm text-gray-600">No points credit requests match this status.</p>}
        </div>}</RewardPage>}
      {!preview && <p className="mt-4 text-xs text-gray-500">Resolved history shows the 100 most recent decisions. For card or bank refunds, use the original payment workflow.</p>}
    </section>}

    {tab === 'Offers' && <section className="restnest-card p-6">
      <h3 className="font-serif text-2xl">Rewards eligibility</h3>
      <RewardFacts items={[
        ['Accommodation', 'Eligible bookings can earn points after checkout and full payment. The booking balance and accommodation cap determine the available credit.'],
        ['Concierge and stay extras', 'Managed in Services. The current rewards policy covers accommodation.'],
        ['Bonus promotions', 'Promotion codes and earning multipliers are not configured in Rewards.'],
      ]} />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h4 className="font-medium">Service catalogue</h4>
        <button type="button" className={secondary} onClick={onOpenServices}>Manage services</button>
      </div>
      <RewardPage rows={services}>{page => page.length ? <ul className="mt-3 divide-y rounded-lg border border-gray-200">
        {page.map(service => <li key={service.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
          <div><strong>{service.title}</strong><p className="mt-1 text-gray-600">{service.category}</p></div>
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs">{service.active ? 'Published' : 'Draft'}</span>
        </li>)}
      </ul> : <p className="mt-3 text-sm text-gray-600">No services in the catalogue yet.</p>}</RewardPage>
    </section>}

    {tab === 'Support' && <section className="restnest-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="font-serif text-2xl">Missing points requests</h3>
          <p className="mt-2 text-sm text-gray-600">{openSupport.length} open · {supportRequests.length - openSupport.length} resolved</p>
        </div>
        <button type="button" className={primary} onClick={onOpenSupport}>Open support workspace</button>
      </div>
      <label className="mt-4 grid w-fit gap-2 text-sm">Support status
        <select className={fieldClass} value={supportStatus} onChange={event => setSupportStatus(event.target.value)}>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
        </select>
      </label>
      <RewardPage key={supportStatus} rows={visibleSupport}>{page => page.length ? <div className="mt-4 divide-y rounded-lg border border-gray-200">
        {page.map(request => <details key={request.id} className="px-4 py-3 text-sm">
          <summary className="cursor-pointer"><strong className="break-all">{request.guest_email || 'Guest'}</strong><span className="ml-3 text-gray-600">{request.status.replace(/_/g, ' ')}</span></summary>
          <p className="mt-3 whitespace-pre-wrap break-words text-gray-700">{request.message}</p>
          {request.reply && <p className="mt-3 whitespace-pre-wrap break-words text-gray-600"><strong>Staff reply</strong><br />{request.reply}</p>}
        </details>)}
      </div> : <p className="mt-4 text-sm text-gray-600">No {supportStatus} missing-points requests.</p>}</RewardPage>
    </section>}

    {tab === 'Integration' && <section className="restnest-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-1 text-[#344054]" size={22} aria-hidden="true" />
          <div><h3 className="font-serif text-2xl">Rewards integration</h3><p className="mt-2 text-sm text-gray-600">Data sources and staff responsibilities</p></div>
        </div>
        {!preview && <button type="button" className={secondary} disabled={liveLoading} onClick={() => setRefresh(value => value + 1)}>Refresh records</button>}
      </div>
      <RewardFacts items={[
        ['Records in this workspace', preview ? 'Browser preview records' : liveLoading ? 'Loading from the RestNest database' : loadError ? 'Could not read the RestNest database' : 'Loaded from the RestNest database'],
        ['Hostaway reservations', 'Linked reservation status, stay dates, payment balance and eligible accommodation amounts inform reconciliation.'],
        ['Guest verification', 'Rewards use verified RestNest accounts and bookings linked to those accounts.'],
        ['Points ledger', 'RestNest records awards, redemptions and adjustments. Repeated reconciliation avoids duplicate awards.'],
        ['Accommodation credits', 'Staff records the credit in the booking system and confirms the points request here.'],
        ['Sync monitoring', 'This screen shows database records. It cannot confirm the last Hostaway sync or scheduled job health.'],
      ]} />
    </section>}

    {creditAction && <RewardModal label="Confirm points credit decision" onClose={() => { if (!resolving) setCreditAction(null); }}>
      <h3 className="font-serif text-2xl">{creditAction.resolution === 'applied' ? 'Confirm credit applied' : 'Cancel points request'}</h3>
      <RewardFacts items={[['Booking', creditAction.item.reservation_id], ['Reserved points', points(creditAction.item.points)], ['Credit', cad(creditAction.item.credit_cents / 100)]]} />
      <p className="mt-4 text-sm leading-6 text-gray-700">{creditAction.resolution === 'applied'
        ? 'Continue once the accommodation credit is recorded for this booking. The reserved points will be redeemed.'
        : 'This returns the reserved points to the guest’s available balance.'}</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={secondary} disabled={resolving} onClick={() => { setError(''); setCreditAction(null); }}>Go back</button>
        <button type="button" className={primary} disabled={resolving} onClick={() => void resolveRedemption(creditAction.item, creditAction.resolution)}>
          {resolving ? 'Saving…' : creditAction.resolution === 'applied' ? 'Confirm applied' : 'Cancel and return points'}
        </button>
      </div>
    </RewardModal>}

    {!preview && recipient && <AddPointsDialog member={recipient} onClose={() => setRecipient(null)}
      onAdded={value => {
        setNotice(`Added ${points(value)} points to ${recipient.email}. Recorded in Transactions.`);
        setRefresh(previous => previous + 1);
      }} />}
    {action ? <RewardModal label={action.kind === 'hold' ? 'Add points hold' : 'Adjust points'} onClose={() => setAction(null)}><form onSubmit={commitAction} className="space-y-4"><h3 className="font-serif text-2xl">{action.kind === 'hold' ? 'Add hold' : 'Adjust points'}</h3><label className="block text-sm">{action.kind === 'hold' ? 'Points to reserve' : 'Points to add or subtract'}<input autoFocus required type="number" step="1" min={action.kind === 'hold' ? 1 : -1000000} max={1000000} value={amount} onChange={event => setAmount(event.target.value)} className="mt-2 w-full rounded-lg border border-gray-300 p-3" /></label><label className="block text-sm">Reason<textarea required maxLength={200} value={reason} onChange={event => setReason(event.target.value)} className="mt-2 w-full rounded-lg border border-gray-300 p-3" /></label>{error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}<div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={() => setAction(null)}>Cancel</button><button className={primary}>Save in preview</button></div></form></RewardModal> : null}
    {inspected ? <RewardModal label="Award preview" onClose={() => setInspected(null)}><h3 className="font-serif text-2xl">{inspected.title}</h3><dl className="mt-5 space-y-3 text-sm"><div><dt className="text-gray-500">Reference</dt><dd>{inspected.id}</dd></div><div><dt className="text-gray-500">Eligible spending</dt><dd>{cad(inspected.eligibleCad)}</dd></div><div><dt className="text-gray-500">Points</dt><dd>{points(inspected.points)}</dd></div><div><dt className="text-gray-500">Status</dt><dd>{inspected.reason}</dd></div></dl><button type="button" className={`${secondary} mt-6`} onClick={() => setInspected(null)}>Close</button></RewardModal> : null}
    <p className="text-xs text-gray-500">RestNest Hospitality · Amounts in CAD. {preview ? 'The sample rewards data is saved in this browser.' : 'Points are reconciled from eligible accommodation costs.'}</p>
  </section>;
}
