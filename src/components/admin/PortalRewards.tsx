import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { PortalGuestProfile } from './PortalGuestDialog';
import { supabase } from '../../lib/supabase';

type Tab = 'Overview' | 'Rules' | 'Transactions' | 'Refunds' | 'Offers' | 'Support' | 'Integration';
type Balance = { id: string; name: string; email: string; available: number; pending: number; reserved: number; member: boolean };
type Award = { id: string; title: string; guestId: string; channel: string; eligibleCad: number; points: number; status: 'awarded' | 'pending' | 'ready' | 'excluded'; reason: string };
type Movement = { id: string; guestId: string; points: number; kind: string; note: string; at: string };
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
type LiveRedemption = { id: string; account_id: string; reservation_id: string; points: number; credit_cents: number; status: string; created_at: string; email?: string };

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

function loadPreview(): PreviewState {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved && Array.isArray(saved.balances) && Array.isArray(saved.awards) && Array.isArray(saved.movements)) return { ...saved, settings: saved.settings || sampleSettings, settingsHistory: Array.isArray(saved.settingsHistory) ? saved.settingsHistory : [] };
  } catch { /* A malformed browser preview starts from the supplied sample. */ }
  return sampleState;
}

function downloadCsv(name: string, headings: string[], rows: Array<Array<string | number>>) {
  const cell = (value: string | number) => {
    const safe = String(value).replace(/^[=+\-@\t\r]/, "'$&");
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
  return <dialog ref={dialog} aria-label={label} onCancel={onClose} className="w-full max-w-md rounded-xl border border-[#d0d5dd] bg-white p-6 shadow-2xl backdrop:bg-gray-950/50">{children}</dialog>;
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
    <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Programme settings</h3><p className="mt-2 text-sm leading-6 text-gray-600">Changes apply to future purchase snapshots and awards. Previously earned values and redemption records remain unchanged.</p>
      {preview ? <form className="mt-6 space-y-6" onSubmit={onSave}>
        <div className="grid gap-5 sm:grid-cols-2">{numeric.map(item => <label key={item.key} className="text-sm">{item.label}<input required className={field} type="number" min={item.min} max={item.max} step={item.step} value={draft[item.key]} onChange={event => onChange({ ...draft, [item.key]: event.target.value === '' ? NaN : Number(event.target.value) })} /></label>)}
          <label className="text-sm">Programme launch date<input required type="date" className={field} value={draft.launchDate} onChange={event => onChange({ ...draft, launchDate: event.target.value })} /></label>
          <label className="text-sm">Commission calculated<select className={field} value={draft.commissionBasis} onChange={event => onChange({ ...draft, commissionBasis: event.target.value as ProgrammeSettings['commissionBasis'] })}><option value="before">Before points redemption</option><option value="after">After points redemption</option></select></label>
        </div>
        <fieldset><legend className="mb-3 font-serif text-xl">Eligible booking channels</legend><div className="grid gap-3 sm:grid-cols-2">{(Object.keys(draft.channels) as Array<keyof ProgrammeSettings['channels']>).map(channel => <label key={channel} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft.channels[channel]} onChange={event => onChange({ ...draft, channels: { ...draft.channels, [channel]: event.target.checked } })} />{channel}</label>)}</div></fieldset>
        <fieldset><legend className="mb-3 font-serif text-xl">Special booking rules</legend><div className="grid gap-3 sm:grid-cols-2">{bookingRules.map(rule => <label key={rule.key} className="flex items-center gap-3 text-sm"><input type="checkbox" checked={draft[rule.key]} onChange={event => onChange({ ...draft, [rule.key]: event.target.checked })} />{rule.label}</label>)}</div></fieldset>
        <fieldset><legend className="mb-3 font-serif text-xl">Tax handling · accountant review</legend><div className="grid gap-5 sm:grid-cols-3">{(['GST', 'PST', 'MRDT'] as const).map(tax => <label key={tax} className="text-sm">{tax} treatment<select className={field} value={draft.taxTreatment[tax]} onChange={event => onChange({ ...draft, taxTreatment: { ...draft.taxTreatment, [tax]: event.target.value as 'invoice' | 'discount' } })}><option value="invoice">Keep approved invoice amount unchanged</option><option value="discount">Reduction after points · accountant approval required</option></select></label>)}</div><label className="mt-5 block text-sm">Accountant approval reference / status<input maxLength={200} className={field} value={draft.taxReview} onChange={event => onChange({ ...draft, taxReview: event.target.value })} /></label><p className="mt-4 text-sm leading-6 text-gray-600">Taxes, cleaning and deposits do not earn points or accept redemption. Live tax mapping needs approval. Redemption starts at 100 points in multiples of 100. Points have no expiry or inactivity fee in this preview.</p></fieldset>
        <button className={primary}>Save prospective settings</button>
      </form> : <div className="mt-5 rounded-lg bg-[#f3f4f6] p-4 text-sm leading-6 text-gray-700">RestNest manages its own rewards. The earning rate, redemption value, accommodation-only eligibility and post-stay award timing are confirmed. Booking-channel eligibility, redemption limits and refund handling still require approval. Preview changes do not update live guest balances.</div>}
    </section>
    <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Legal launch checklist</h3><p className="mt-3 text-sm"><strong>Terms status: Draft · approval required</strong></p><p className="mt-3 max-w-3xl text-sm leading-7 text-gray-600">Review point classification, provincial rules, account and programme closure, notice of changes, preservation of earned value, privacy retention and contact details. Tax treatment and funding agreements require approval before live use. This preview cannot mark terms as legally approved.</p></section>
  </div>;
}

export function PortalRewards({ preview, guests, supportRequests, onOpenSupport }: {
  preview: boolean;
  guests: PortalGuestProfile[];
  supportRequests: Array<{ id: string; guest_email: string; message: string; status: string; reply: string | null }>;
  onOpenSupport: () => void;
}) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [state, setState] = useState<PreviewState>(loadPreview);
  const [settingsDraft, setSettingsDraft] = useState<ProgrammeSettings>(() => loadPreview().settings);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<Action>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [inspected, setInspected] = useState<Award | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [liveRedemptions, setLiveRedemptions] = useState<LiveRedemption[]>([]);
  const [liveBalances, setLiveBalances] = useState<Balance[]>([]);
  const [liveMovements, setLiveMovements] = useState<Movement[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);
  useEffect(() => { if (!preview) return; try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Browser storage is optional. */ } }, [state, preview]);
  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    setLiveLoading(true);
    Promise.all([
      supabase.from('guest_reward_redemptions').select('id,account_id,reservation_id,points,credit_cents,status,created_at').order('created_at', { ascending: false }).limit(100),
      supabase.from('guest_accounts').select('id,email'),
      supabase.from('guest_reward_wallets').select('account_id,balance,reserved'),
      supabase.from('guest_reward_entries').select('id,account_id,points,kind,description,created_at').order('created_at', { ascending: false }).limit(200),
    ]).then(([redemptions, accounts, wallets, entries]) => {
      if (redemptions.error) throw redemptions.error;
      if (accounts.error) throw accounts.error;
      if (wallets.error) throw wallets.error;
      if (entries.error) throw entries.error;
      const emails = new Map((accounts.data || []).map(account => [account.id, account.email]));
      const names = new Map(guests.filter(guest => guest.email).map(guest => [guest.email.toLowerCase(), guest.name]));
      if (!cancelled) {
        setLiveRedemptions((redemptions.data || []).map(item => ({ ...item, email: emails.get(item.account_id) })));
        setLiveBalances((wallets.data || []).map(wallet => {
          const email = emails.get(wallet.account_id) || '';
          return { id: wallet.account_id, email, name: names.get(email.toLowerCase()) || email || 'Guest', available: Number(wallet.balance), pending: 0, reserved: Number(wallet.reserved), member: true };
        }));
        setLiveMovements((entries.data || []).map(entry => ({ id: entry.id, guestId: emails.get(entry.account_id) || entry.account_id, points: Number(entry.points), kind: entry.kind, note: entry.description, at: entry.created_at })));
      }
    }).catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load rewards requests.'); })
      .finally(() => { if (!cancelled) setLiveLoading(false); });
    return () => { cancelled = true; };
  }, [preview, guests]);

  async function resolveRedemption(item: LiveRedemption, resolution: 'applied' | 'cancelled') {
    setError(''); setNotice('');
    const note = resolution === 'applied' ? `Accommodation credit applied to Hostaway booking #${item.reservation_id}` : 'Points request cancelled';
    const { error: resolveError } = await supabase.rpc('resolve_guest_reward_redemption', { redemption_id: item.id, resolution, note });
    if (resolveError) { setError(resolveError.message); return; }
    setLiveRedemptions(current => current.map(value => value.id === item.id ? { ...value, status: resolution } : value));
    setNotice(resolution === 'applied' ? 'Points marked as applied. Confirm the matching accommodation credit in Hostaway.' : 'Reserved points returned to the guest.');
  }

  const members = preview ? state.balances : liveBalances;
  const visibleMembers = members.filter(member => `${member.name} ${member.email}`.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim()));
  const openSupport = supportRequests.filter(request => request.status !== 'resolved' && (request.message || request.guest_email));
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

  return <section className="space-y-6" aria-label="Rewards administration">
    <p className="text-sm text-gray-600">RestNest rewards: earn 2 points per CAD $1 of eligible accommodation cost after a completed stay. Redeem 100 points for CAD $1 toward eligible accommodation purchases. Taxes and fees are excluded.</p>
    <div><p className="text-xs uppercase tracking-widest text-[#344054]">RestNest rewards</p><h2 className="mt-2 font-serif text-4xl">Reward the return.</h2><p className="mt-2 text-sm text-gray-500">Review guests, programme rules and every points movement.</p></div>
    <nav className="flex flex-wrap gap-2" aria-label="Rewards admin sections">{(['Overview', 'Rules', 'Transactions', 'Refunds', 'Offers', 'Support', 'Integration'] as Tab[]).map(value => <button type="button" key={value} aria-current={tab === value ? 'page' : undefined} onClick={() => { setTab(value); setNotice(''); setError(''); }} className={tab === value ? primary : secondary}>{value}</button>)}</nav>
    <p className="rounded-lg border-l-2 border-[#667085] bg-[#f3f4f6] p-4 text-sm leading-6 text-gray-700">{preview ? 'Browser preview with fictional rewards records. Point changes stay on this device.' : 'Live RestNest rewards wallets and transaction ledger. Awards reconcile against completed, fully paid Hostaway stays.'}</p>
    {notice ? <p role="status" className="rounded-lg bg-[#f3f4f6] p-3 text-sm">{notice}</p> : null}
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}

    {tab === 'Overview' ? <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
        ['Outstanding points', points(outstanding)], ['Estimated redemption cost', cad(outstanding / 100)],
        ['Pending awards', points(pending)], ['Open support', points(openSupport.length)],
      ].map(([label, value]) => <article key={label} className="restnest-card p-6"><p className="text-sm text-gray-500">{label}</p><strong className="mt-3 block font-serif text-3xl font-normal">{value}</strong></article>)}</div>
      <section className="restnest-card p-6"><label className="block max-w-md text-sm">Search guests<input type="search" className="mt-2 w-full rounded-lg border border-gray-300 p-3" placeholder="Name or email" value={search} onChange={event => setSearch(event.target.value)} /></label><div className="mt-5 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th scope="col">Guest</th><th scope="col">Balance</th><th scope="col">Membership</th><th scope="col">Actions</th></tr></thead><tbody>{visibleMembers.map(member => <tr key={member.id} className="border-b"><td><strong>{member.name}</strong><p className="mt-1 text-xs text-gray-500">{member.email || 'Email unavailable'}</p></td><td>{points(member.available)} available<br />{points(member.pending)} pending<br />{points(member.reserved)} reserved</td><td>{member.member ? 'Verified rewards account' : 'Not enrolled'}</td><td>{preview ? <div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={() => { setAction({ kind: 'adjust', guestId: member.id }); setAmount(''); setReason(''); }}>Adjust points</button><button type="button" className={secondary} onClick={() => { setAction({ kind: 'hold', guestId: member.id }); setAmount(''); setReason(''); }}>Add hold</button>{member.reserved > 0 ? <button type="button" className={secondary} onClick={() => releaseHold(member)}>Release hold</button> : null}</div> : <span className="text-gray-500">Use Points credits to resolve reserved points.</span>}</td></tr>)}</tbody></table></div>{visibleMembers.length === 0 ? <p className="mt-4 text-sm text-gray-500">No rewards accounts match this search.</p> : null}</section>
      <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Booking awards</h3><p className="mt-2 text-sm text-gray-500">Only eligible accommodation cost earns points after the stay is completed. Taxes, fees and services are excluded. Replaying an awarded record does not add points again.</p>{preview ? <div className="mt-4 divide-y divide-gray-200">{state.awards.map(award => <article key={award.id} className="flex flex-wrap items-center justify-between gap-4 py-5"><div><h4 className="font-medium">{award.title} · {award.id}</h4><p className="mt-1 text-sm text-gray-600">{award.channel} · {cad(award.eligibleCad)} eligible · {points(award.points)} points</p><p className="mt-1 text-xs text-gray-500">{award.reason}</p></div><div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={() => setInspected(award)}>Inspect / preview</button><button type="button" className={secondary} onClick={() => replayAward(award)}>Replay sync</button>{award.status === 'pending' ? <button type="button" className={primary} onClick={() => { setState(previous => ({ ...previous, awards: previous.awards.map(item => item.id === award.id ? { ...item, status: 'ready', reason: 'Completion simulated in this browser' } : item) })); setNotice('Ready for a single replay in this browser preview.'); }}>Simulate completed stay</button> : null}</div></article>)}</div> : <p className="mt-5 text-sm text-gray-500">Award events will appear after Hostaway reports an eligible stay as completed.</p>}</section>
    </> : null}

    {tab === 'Rules' ? <ProgrammeRules preview={preview} draft={settingsDraft} onChange={setSettingsDraft} onSave={saveSettings} /> : null}
    {tab === 'Transactions' ? <div className="space-y-5"><div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={() => downloadCsv(preview ? 'restnest-preview-points-transactions.csv' : 'restnest-points-transactions.csv', ['Date', 'Guest', 'Type', 'Points', 'Reason'], (preview ? state.movements : liveMovements).map(item => [item.at, item.guestId, item.kind, item.points, item.note]))}>Export transactions CSV</button><button type="button" className={secondary} onClick={() => downloadCsv(preview ? 'restnest-preview-points-balances.csv' : 'restnest-points-balances.csv', ['Guest ID', 'Name', 'Email', 'Available', 'Pending', 'Reserved'], members.map(item => [item.id, item.name, item.email, item.available, item.pending, item.reserved]))}>Export balances CSV</button></div><section className="restnest-card p-6"><h3 className="font-serif text-2xl">Points transaction ledger</h3>{(preview ? state.movements : liveMovements).length ? <div className="mt-4 divide-y divide-gray-200">{(preview ? state.movements : liveMovements).map(item => <div key={item.id} className="flex flex-wrap justify-between gap-3 py-4 text-sm"><div><strong>{item.kind}</strong><p className="text-gray-500">{item.note} · {item.guestId}</p></div><div className="text-right"><strong>{item.points > 0 ? '+' : ''}{points(item.points)}</strong><p className="text-gray-500">{new Date(item.at).toLocaleString('en-CA')}</p></div></div>)}</div> : <p className="mt-3 text-sm text-gray-500">No points transactions yet.</p>}</section><section className="restnest-card p-6"><h3 className="font-serif text-2xl">Settings history</h3>{preview && state.settingsHistory.length ? <div className="mt-4 space-y-3">{state.settingsHistory.map(change => <details key={`${change.at}-${change.after.version}`} className="rounded-lg border border-gray-200 p-4 text-sm"><summary>Version {change.after.version} · {change.actor} · {change.at}</summary><pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify({ before: change.before, after: change.after }, null, 2)}</pre></details>)}</div> : <p className="mt-3 text-sm text-gray-500">No settings changes recorded.</p>}</section></div> : null}
    {tab === 'Refunds' ? <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Points credits and refunds</h3>{preview ? <p className="mt-3 text-sm text-gray-500">No refund movements in this browser preview.</p> : liveLoading ? <p className="mt-3 text-sm text-gray-500">Loading points requests…</p> : <div className="mt-4 divide-y divide-gray-200">{liveRedemptions.length === 0 ? <p className="text-sm text-gray-500">No points requests.</p> : liveRedemptions.map(item => <article key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4 text-sm"><div><strong>{item.email || 'Guest'} · Booking #{item.reservation_id}</strong><p className="mt-1 text-gray-500">{points(item.points)} points · {cad(item.credit_cents / 100)} credit · {item.status}</p></div>{item.status === 'requested' ? <div className="flex gap-2"><button type="button" className={primary} onClick={() => void resolveRedemption(item, 'applied')}>Mark applied</button><button type="button" className={secondary} onClick={() => void resolveRedemption(item, 'cancelled')}>Cancel request</button></div> : null}</article>)}</div>}</section> : null}
    {tab === 'Offers' ? <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Offers</h3><p className="mt-3 text-sm text-gray-500">RestNest manages reward offers. Eligible purchases need confirmation. Guest stay extras are managed in the Services section of this workspace.</p></section> : null}
    {tab === 'Support' ? <section className="restnest-card p-6"><h3 className="font-serif text-2xl">Missing points requests</h3>{openSupport.length ? <div className="mt-4 divide-y divide-gray-200">{openSupport.map(request => <article key={request.id} className="py-4 text-sm"><strong>{request.guest_email}</strong><p className="mt-1 text-gray-600">{request.message}</p><p className="mt-1 text-xs text-gray-500">{request.status}</p></article>)}</div> : <p className="mt-3 text-sm text-gray-500">No open requests.</p>}<button type="button" className={`${secondary} mt-4`} onClick={onOpenSupport}>Open support workspace</button></section> : null}
    {tab === 'Integration' ? <section className="restnest-card p-6"><div className="flex items-start gap-3"><ShieldCheck className="mt-1 text-[#344054]" size={22} aria-hidden="true" /><div><h3 className="font-serif text-2xl">RestNest rewards integration</h3><p className="mt-3 max-w-2xl text-sm leading-7 text-gray-600">Guest accounts use a RestNest points wallet and immutable ledger. Awards reconcile from Hostaway after checkout and full payment, using accommodation cost only. Repeated synchronization is idempotent. Guest redemption requests reserve points until staff confirms the matching Hostaway accommodation credit or cancels the request.</p></div></div></section> : null}

    {action ? <RewardModal label={action.kind === 'hold' ? 'Add points hold' : 'Adjust points'} onClose={() => setAction(null)}><form onSubmit={commitAction} className="space-y-4"><h3 className="font-serif text-2xl">{action.kind === 'hold' ? 'Add hold' : 'Adjust points'}</h3><label className="block text-sm">{action.kind === 'hold' ? 'Points to reserve' : 'Points to add or subtract'}<input autoFocus required type="number" step="1" min={action.kind === 'hold' ? 1 : -1000000} max={1000000} value={amount} onChange={event => setAmount(event.target.value)} className="mt-2 w-full rounded-lg border border-gray-300 p-3" /></label><label className="block text-sm">Reason<textarea required maxLength={200} value={reason} onChange={event => setReason(event.target.value)} className="mt-2 w-full rounded-lg border border-gray-300 p-3" /></label>{error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}<div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={() => setAction(null)}>Cancel</button><button className={primary}>Save in preview</button></div></form></RewardModal> : null}
    {inspected ? <RewardModal label="Award preview" onClose={() => setInspected(null)}><h3 className="font-serif text-2xl">{inspected.title}</h3><dl className="mt-5 space-y-3 text-sm"><div><dt className="text-gray-500">Reference</dt><dd>{inspected.id}</dd></div><div><dt className="text-gray-500">Eligible spending</dt><dd>{cad(inspected.eligibleCad)}</dd></div><div><dt className="text-gray-500">Points</dt><dd>{points(inspected.points)}</dd></div><div><dt className="text-gray-500">Status</dt><dd>{inspected.reason}</dd></div></dl><button type="button" className={`${secondary} mt-6`} onClick={() => setInspected(null)}>Close</button></RewardModal> : null}
    <p className="text-xs text-gray-500">RestNest Hospitality · Amounts in CAD. {preview ? 'The sample rewards data is saved in this browser.' : 'Live points are reconciled from eligible Hostaway accommodation costs.'}</p>
  </section>;
}
