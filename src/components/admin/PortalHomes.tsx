import { FormEvent, useEffect, useRef, useState } from 'react';
import { X, House, Plus, MapPin } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { parseGuideSections, type GuideSection } from '../../../restnest-nextjs/src/lib/guest-portal/guide-sections';
import styles from './GuestPortalOperations.module.css';
import { HomeGuideSectionEditor } from './HomeGuideSectionEditor';
import { GuidePhotoField } from './GuidePhotoField';

interface Home { id: string; title: string; city: string | null; max_guests: number }
interface Area { id: string; name: string }
interface HostawayHome {
  propertyId: string; listingId: number; name: string | null; city: string | null; personCapacity: number | null;
  address: string | null; publicAddress: string | null; description: string | null; accessInstructions: string | null;
  cleaningInstruction: string | null; houseManual: string | null; houseRules: string | null;
  wifiUsername: string | null; wifiPassword: string | null; checkInTimeStart: number | null; checkOutTime: number | null;
  doorCodeConfigured: boolean;
}
interface Guide {
  property_id: string; area_id: string | null; home_name: string; city: string; area_label: string; sleeps: number | null;
  address: string; check_in_time: string | null; check_out_time: string | null; parking: string;
  wifi_name: string; wifi_password: string; sections: GuideSection[];
}
interface Selection { id: string; area_id: string; title: string; description: string; category: 'restaurants' | 'activities' | 'essentials'; url: string | null; image_url?: string | null; image_alt?: string | null; sort_order: number }
const columns = 'property_id,area_id,home_name,city,area_label,sleeps,address,check_in_time,check_out_time,parking,wifi_name,wifi_password,sections';
const emptyGuide = (home: Home): Guide => ({ property_id: home.id, area_id: null, home_name: home.title, city: home.city ?? '', area_label: '', sleeps: home.max_guests, address: '', check_in_time: null, check_out_time: null, parking: '', wifi_name: '', wifi_password: '', sections: [] });
const previewHomes: Home[] = [
  { id: 'demo-chateau', title: 'Château Okanagan', city: 'Kelowna', max_guests: 16 },
  { id: 'demo-lakeside', title: 'Lakeside Luxe', city: 'Kelowna', max_guests: 10 },
  { id: 'demo-caban', title: 'Caban Penthouse', city: 'Kelowna', max_guests: 6 },
  { id: 'demo-belmont', title: 'Belmont Estate', city: 'Whistler', max_guests: 14 },
  { id: 'demo-whistler', title: 'Whistler Lodge & Spa', city: 'Whistler', max_guests: 20 },
];
const previewSections: GuideSection[] = [
  { id: 'settling-in', title: 'Settling in', instructions: 'Please take a moment to familiarise yourself with the home. Your host can help with any questions.' },
  { id: 'heating-cooling', title: 'Heating & cooling', instructions: 'Use the wall thermostat to adjust the temperature. Please keep windows closed while heating or cooling is running.' },
  { id: 'house-guidelines', title: 'House guidelines', instructions: 'Please respect the neighbours and the occupancy limit on your booking. Smoking and unapproved events are not permitted.' },
  { id: 'checkout', title: 'Checkout', instructions: 'Start the dishwasher, place used towels in the bathrooms, check for personal belongings, and lock the front door.' },
];
const previewSelections: Selection[] = [
  { id: 'demo-cedarcreek', area_id: 'kelowna', title: 'Home Block at CedarCreek', category: 'restaurants', description: '', url: null, sort_order: 0 },
  { id: 'demo-summerhill', area_id: 'kelowna', title: 'Summerhill Pyramid Winery', category: 'activities', description: '', url: null, sort_order: 1 },
  { id: 'demo-gyro', area_id: 'kelowna', title: 'Gyro Beach', category: 'activities', description: '', url: null, sort_order: 2 },
  { id: 'demo-bigwhite', area_id: 'kelowna', title: 'Big White Ski Resort', category: 'activities', description: '', url: null, sort_order: 3 },
  { id: 'demo-essentials', area_id: 'kelowna', title: 'Kelowna essentials', category: 'essentials', description: '', url: null, sort_order: 4 },
];
const field = 'mt-2 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#667085]';
const secondary = 'rounded-lg border border-[#d0d5dd] px-4 py-2 text-sm hover:bg-[#f3f4f6] disabled:opacity-50';
const sourceBadge = <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Hostaway</span>;
const hostawayApiOrigin = () => {
  const configured = import.meta.env.VITE_GUEST_PORTAL_API_ORIGIN?.trim().replace(/\/$/, '');
  if (configured) return configured;
  if (window.location.hostname.startsWith('admin-staging.')) {
    return `${window.location.protocol}//${window.location.hostname.replace(/^admin-staging\./, 'guest-staging.')}`;
  }
  if (['localhost', '127.0.0.1'].includes(window.location.hostname)) return 'http://localhost:3000';
  return 'https://restnest.ca';
};

async function loadHostawayHomes(): Promise<HostawayHome[]> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Admin authentication required');
  const response = await fetch(`${hostawayApiOrigin()}/api/admin/hostaway/homes`, {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Hostaway homes unavailable');
  const payload = await response.json() as { homes?: HostawayHome[] };
  return payload.homes ?? [];
}

const hour = (value: number | null) => value == null ? null : `${String(value).padStart(2, '0')}:00`;
const areaKey = (value: string | null | undefined) => value?.trim().toLocaleLowerCase('en-CA').replace(/[^a-z0-9]+/g, ' ').trim() ?? '';
const matchedArea = (guide: Guide, home: Home, hostaway: HostawayHome | undefined, areas: Area[]) => guide.area_id
  ? areas.find(area => area.id === guide.area_id)
  : areas.find(area => areaKey(area.name) === areaKey(hostaway?.city || guide.city || home.city));
const hostawaySections = (home?: HostawayHome): Array<[string, string]> => home ? [
  ['About your stay', home.description],
  ['Access & arrival', home.accessInstructions],
  ['House manual', home.houseManual],
  ['House rules', home.houseRules],
  ['Checkout & cleaning', home.cleaningInstruction],
].flatMap(([title, instructions]) => instructions ? [[title, instructions] as [string, string]] : []) : [];

export function PortalHomes({ preview }: { preview: boolean }) {
  const collectionTop = useRef<HTMLDivElement>(null);
  const [homes, setHomes] = useState<Home[]>([]);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [hostawayHomes, setHostawayHomes] = useState<Record<string, HostawayHome>>({});
  const [areas, setAreas] = useState<Area[]>([]);
  const [selections, setSelections] = useState<Selection[]>([]);
  const [selected, setSelected] = useState<Home | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [hostawayError, setHostawayError] = useState('');
  const [loading, setLoading] = useState(false);
  const enabled = import.meta.env.VITE_ENABLE_GUEST_HOME_DETAILS === 'true';
  useEffect(() => {
    setError(''); setHostawayError(''); setSelected(null); setPage(1);
    if (preview) {
      setHomes(previewHomes); setAreas([{ id: 'kelowna', name: 'Kelowna' }, { id: 'whistler', name: 'Whistler' }]);
      setGuides(previewHomes.map(home => ({
        ...emptyGuide(home), area_id: home.city?.toLowerCase() ?? null,
        area_label: home.id === 'demo-chateau' ? 'On Okanagan Lake' : '',
        address: home.id === 'demo-chateau' ? 'Sample lakeshore address · Kelowna, BC' : '',
        check_in_time: '16:00', check_out_time: '11:00',
        wifi_name: home.id === 'demo-chateau' ? 'RestNest-Guest-Demo' : '',
        wifi_password: home.id === 'demo-chateau' ? 'SampleStay2026' : '',
        parking: home.id === 'demo-chateau' ? 'Two vehicles may park in the driveway. Keep access to the garage clear.' : '',
        sections: previewSections.map(section => ({ ...section })),
      })));
      setSelections(previewSelections); return;
    }
    setHomes([]); setGuides([]); setAreas([]); setSelections([]); setHostawayHomes({});
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      supabase.from('properties').select('id,title,city,max_guests').order('title'),
      supabase.from('guest_property_guides').select(columns),
      supabase.from('guest_guide_areas').select('id,name').order('name'),
      supabase.from('guest_guide_recommendations').select('id,area_id,title,description,category,url,image_url,image_alt,sort_order').order('sort_order'),
      loadHostawayHomes().catch(() => { if (!cancelled) setHostawayError('Hostaway details could not be loaded. Local fallback values are shown.'); return []; }),
    ]).then(([propertyResult, guideResult, areaResult, selectionResult, hostawayResult]) => {
      if (cancelled) return;
      if (propertyResult.error || guideResult.error || areaResult.error || selectionResult.error) throw new Error('Load failed');
      setHomes(propertyResult.data ?? []); setAreas(areaResult.data ?? []); setSelections(selectionResult.data as Selection[] ?? []);
      setGuides((guideResult.data ?? []).map(item => ({ ...item, sections: parseGuideSections(item.sections) ?? [] })) as Guide[]);
      setHostawayHomes(Object.fromEntries((hostawayResult as HostawayHome[]).map(item => [item.propertyId, item])));
    }).catch(() => { if (!cancelled) setError('Homes could not be loaded. Please refresh and try again.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [preview, enabled]);

  const pageSize = 9;
  const pageCount = Math.max(1, Math.ceil(homes.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const visibleHomes = homes.slice(pageStart, pageStart + pageSize);
  const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
  function goToPage(nextPage: number) {
    setPage(nextPage);
    requestAnimationFrame(() => collectionTop.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    }));
  }

  async function saveGuide(draft: Guide) {
    let saved = draft;
    if (!preview) {
      const { data, error: failure } = await supabase.from('guest_property_guides').upsert({ ...draft, updated_at: new Date().toISOString() }, { onConflict: 'property_id' }).select(columns).single();
      if (failure) throw failure;
      saved = data as Guide;
    }
    setGuides(previous => [...previous.filter(item => item.property_id !== saved.property_id), saved]);
  }
  async function saveSelection(draft: Selection) {
    let saved = draft;
    if (!preview) {
      const { data, error: failure } = await supabase.from('guest_guide_recommendations').upsert(draft).select('id,area_id,title,description,category,url,image_url,image_alt,sort_order').single();
      if (failure) throw failure;
      saved = data as Selection;
    }
    setSelections(previous => [...previous.filter(item => item.id !== saved.id), saved]);
  }
  async function addArea(name: string): Promise<Area> {
    let area = { id: crypto.randomUUID(), name: name.trim() };
    if (!preview) {
      const { data, error: failure } = await supabase.from('guest_guide_areas').insert({ name: area.name }).select('id,name').single();
      if (failure) throw failure;
      area = data;
    }
    setAreas(previous => [...previous, area]); return area;
  }
  return <section ref={collectionTop} className="scroll-mt-6 flex flex-col gap-6">
    {loading ? <p role="status">Loading homes…</p> : null}
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    {hostawayError ? <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{hostawayError}</p> : null}
    {!preview && !enabled ? <p className="restnest-card p-6 text-sm text-gray-500">Home editing is currently unavailable.</p> : null}
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{visibleHomes.map(home => {
      const guide = guides.find(item => item.property_id === home.id) ?? emptyGuide(home);
      const hostaway = hostawayHomes[home.id];
      const area = matchedArea(guide, home, hostaway, areas);
      const sections = hostawaySections(hostaway).length + guide.sections.length;
      return <article key={home.id} className="restnest-card p-6"><div className="mb-5 flex items-center justify-between gap-3"><House size={22} className="text-[#667085]" aria-hidden="true" />{hostaway ? <span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700">Hostaway connected</span> : null}</div><p className="text-xs uppercase tracking-widest text-[#344054]">{hostaway?.city || guide.city || home.city || 'Location pending'} · Sleeps {hostaway?.personCapacity ?? guide.sleeps ?? home.max_guests}</p><h3 className="mt-3 font-serif text-2xl">{hostaway?.name || guide.home_name || home.title}</h3><dl className="my-5 space-y-3 text-sm"><div className="flex justify-between border-b border-gray-200 pb-3"><dt className="text-gray-500">Check-in</dt><dd>{hour(hostaway?.checkInTimeStart ?? null) || guide.check_in_time?.slice(0, 5) || 'Not set'}</dd></div><div className="flex justify-between"><dt className="text-gray-500">Checkout</dt><dd>{hour(hostaway?.checkOutTime ?? null) || guide.check_out_time?.slice(0, 5) || 'Not set'}</dd></div></dl><p className="mb-5 text-xs text-gray-500">{sections} guide sections · {selections.filter(item => item.area_id === area?.id).length} local selections{area && !guide.area_id ? ` · ${area.name} matched from Hostaway` : ''}</p><button type="button" className={secondary} aria-label={`Edit home & guide: ${home.title}`} onClick={() => setSelected(home)}>Edit home & guide</button></article>;
    })}</div>
    {homes.length > 0 ? <div className={styles.pagination}>
      <p className={styles.paginationSummary}>Showing <strong>{pageStart + 1}–{Math.min(pageStart + pageSize, homes.length)}</strong> of <strong>{homes.length}</strong> homes</p>
      <nav className={styles.pageControls} aria-label="Home pages">
        <button type="button" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>Previous</button>
        {pages.map(pageNumber => <button type="button" key={pageNumber} aria-label={`Page ${pageNumber}`} aria-current={pageNumber === currentPage ? 'page' : undefined} onClick={() => goToPage(pageNumber)}>{pageNumber}</button>)}
        <button type="button" disabled={currentPage === pageCount} onClick={() => goToPage(currentPage + 1)}>Next</button>
      </nav>
    </div> : null}
    {selected ? <HomeGuideEditor key={selected.id} home={selected} guide={guides.find(item => item.property_id === selected.id) ?? emptyGuide(selected)} hostaway={hostawayHomes[selected.id]} areas={areas} selections={selections} preview={preview} onClose={() => setSelected(null)} onSave={saveGuide} onSelectionSave={saveSelection} onAreaAdd={addArea} /> : null}
  </section>;
}

function HomeGuideEditor({ home, guide, hostaway, areas, selections, preview, onClose, onSave, onSelectionSave, onAreaAdd }: {
  home: Home; guide: Guide; hostaway?: HostawayHome; areas: Area[]; selections: Selection[]; preview: boolean;
  onClose: () => void; onSave: (guide: Guide) => Promise<void>;
  onSelectionSave: (selection: Selection) => Promise<void>; onAreaAdd: (name: string) => Promise<Area>;
}) {
  const automaticArea = guide.area_id ? undefined : matchedArea(guide, home, hostaway, areas);
  const initialGuide = { ...guide, area_id: guide.area_id ?? automaticArea?.id ?? null };
  const [draft, setDraft] = useState(initialGuide);
  const [saved, setSaved] = useState(initialGuide);
  const [localDraft, setLocalDraft] = useState<Selection | null>(null);
  const [areaName, setAreaName] = useState('');
  const [busy, setBusy] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => {
    const element = dialog.current; const focused = document.activeElement as HTMLElement | null;
    element?.showModal(); return () => { element?.close(); focused?.focus(); };
  }, []);
  async function run(action: () => Promise<void>, message: string) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); setNotice(message); } catch { setError('Changes could not be saved. Your draft is still available.'); }
    finally { setBusy(false); }
  }
  function saveHome(event: FormEvent) {
    event.preventDefault();
    const sections = parseGuideSections(draft.sections);
    const effectiveName = hostaway?.name?.trim() || draft.home_name.trim();
    const effectiveSleeps = hostaway?.personCapacity ?? draft.sleeps;
    if (!sections || !effectiveName || !Number.isInteger(effectiveSleeps) || effectiveSleeps! < 1 || effectiveSleeps! > 1000) { setError('Check the home name, capacity and guide sections. Photos and videos need HTTPS links; use up to 20 steps of 500 characters each.'); return; }
    const normalized = { ...draft, home_name: draft.home_name.trim(), sections };
    void run(async () => { await onSave(normalized); setDraft(normalized); setSaved(normalized); }, preview ? 'Home saved in the local preview.' : 'Home guide saved.');
  }
  function saveLocal(event: FormEvent) {
    event.preventDefault(); if (!localDraft || dirty || !saved.area_id) return;
    const url = localDraft.url?.trim() || null;
    const imageUrl = localDraft.image_url?.trim() || null;
    if (imageUrl && !/^https:\/\//i.test(imageUrl)) { setError('Use an https photo URL.'); return; }
    try { if (url && !['http:', 'https:'].includes(new URL(url).protocol)) throw new Error(); }
    catch { setError('Use an http or https website URL.'); return; }
    const selection = { ...localDraft, area_id: saved.area_id, title: localDraft.title.trim(), description: localDraft.description.trim(), url, image_url: imageUrl, image_alt: localDraft.image_alt?.trim() || null };
    if (!selection.title) { setError('Enter a selection name.'); return; }
    void run(async () => { await onSelectionSave(selection); setLocalDraft(null); }, preview ? 'Local selection saved in the preview.' : 'Shared area selection saved for all assigned homes.');
  }
  const hostawayGuideSections = hostawaySections(hostaway);
  const hostawayAddress = hostaway?.address || hostaway?.publicAddress || '';
  return <dialog ref={dialog} className={styles.bookingDialog} aria-labelledby="home-guide-title" onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}>
    <header className="mb-6 flex items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-widest text-[#344054]">{home.title}</p><h2 id="home-guide-title" className="mt-2 font-serif text-3xl">Edit home & guide</h2>{hostaway ? <p className="mt-2 text-xs text-emerald-700">Connected to Hostaway listing #{hostaway.listingId}</p> : <p className="mt-2 text-xs text-amber-700">Hostaway details are unavailable for this property.</p>}</div><button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#d0d5dd] text-[#344054] transition-colors hover:bg-[#f3f4f6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#667085] disabled:opacity-50" disabled={busy} aria-label="Close home editor" onClick={onClose}><X size={18} aria-hidden="true" /></button></header>
    <form id="home-form" onSubmit={saveHome} className="space-y-7">
      <fieldset disabled={busy} className="space-y-5"><legend className="mb-4 font-serif text-2xl">Home details</legend><p className="text-sm leading-6 text-gray-500">Hostaway values appear in their normal fields and are read-only. Empty Hostaway fields can be completed here in RestNest.</p><div className="grid gap-5 sm:grid-cols-2">
        <label className="text-sm">Home name{hostaway?.name ? sourceBadge : null}<input required maxLength={120} readOnly={Boolean(hostaway?.name)} className={`${field} read-only:bg-emerald-50/40`} value={hostaway?.name || draft.home_name} onChange={event => setDraft({ ...draft, home_name: event.target.value })} /></label>
        <label className="text-sm">City{hostaway?.city ? sourceBadge : null}<input maxLength={120} readOnly={Boolean(hostaway?.city)} className={`${field} read-only:bg-emerald-50/40`} value={hostaway?.city || draft.city} onChange={event => setDraft({ ...draft, city: event.target.value })} /></label>
        <label className="text-sm">Area<input maxLength={120} className={field} value={draft.area_label} onChange={event => setDraft({ ...draft, area_label: event.target.value })} /></label>
        <label className="text-sm">Sleeps{hostaway?.personCapacity != null ? sourceBadge : null}<input required type="number" min={1} max={1000} step={1} readOnly={hostaway?.personCapacity != null} className={`${field} read-only:bg-emerald-50/40`} value={hostaway?.personCapacity ?? draft.sleeps ?? ''} onChange={event => setDraft({ ...draft, sleeps: event.target.valueAsNumber })} /></label>
        <label className="text-sm sm:col-span-2">Shared local guide area{automaticArea ? sourceBadge : null}<select className={field} value={draft.area_id ?? ''} onChange={event => { setDraft({ ...draft, area_id: event.target.value || null }); setLocalDraft(null); }}><option value="">No area assigned</option>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select>{automaticArea ? <span className="mt-2 block text-xs text-emerald-700">Automatically matched to {automaticArea.name} from the Hostaway city. You can select a different area if needed.</span> : null}</label>
        <label className="text-sm sm:col-span-2">Address{hostawayAddress ? sourceBadge : null}<input maxLength={500} readOnly={Boolean(hostawayAddress)} className={`${field} read-only:bg-emerald-50/40`} value={hostawayAddress || draft.address} onChange={event => setDraft({ ...draft, address: event.target.value })} /></label>
      </div></fieldset>
      <fieldset disabled={busy} className="border-t border-gray-200 pt-5"><legend className="font-serif text-2xl">Arrival & connection</legend><div className="mt-5 grid gap-5 sm:grid-cols-2">
        <label className="text-sm">Check-in time{hostaway?.checkInTimeStart != null ? sourceBadge : null}<input type="time" step={60} readOnly={hostaway?.checkInTimeStart != null} className={`${field} read-only:bg-emerald-50/40`} value={hour(hostaway?.checkInTimeStart ?? null) || draft.check_in_time?.slice(0, 5) || ''} onChange={event => setDraft({ ...draft, check_in_time: event.target.value || null })} /></label>
        <label className="text-sm">Checkout time{hostaway?.checkOutTime != null ? sourceBadge : null}<input type="time" step={60} readOnly={hostaway?.checkOutTime != null} className={`${field} read-only:bg-emerald-50/40`} value={hour(hostaway?.checkOutTime ?? null) || draft.check_out_time?.slice(0, 5) || ''} onChange={event => setDraft({ ...draft, check_out_time: event.target.value || null })} /></label>
        <label className="text-sm">Wi-Fi network{hostaway?.wifiUsername ? sourceBadge : null}<input maxLength={500} readOnly={Boolean(hostaway?.wifiUsername)} className={`${field} read-only:bg-emerald-50/40`} value={hostaway?.wifiUsername || draft.wifi_name} onChange={event => setDraft({ ...draft, wifi_name: event.target.value })} /></label>
        <label className="text-sm">Wi-Fi password{hostaway?.wifiPassword ? sourceBadge : null}<input type="password" maxLength={500} readOnly={Boolean(hostaway?.wifiPassword)} className={`${field} read-only:bg-emerald-50/40`} value={hostaway?.wifiPassword || draft.wifi_password} onChange={event => setDraft({ ...draft, wifi_password: event.target.value })} /></label>
        <label className="text-sm sm:col-span-2">Parking<textarea rows={3} maxLength={4000} className={field} value={draft.parking} onChange={event => setDraft({ ...draft, parking: event.target.value })} /></label>
        {hostaway?.doorCodeConfigured ? <p className="text-sm text-gray-600 sm:col-span-2">Door access {sourceBadge} <span className="ml-2">Configured securely in Hostaway.</span></p> : null}
      </div></fieldset>
      <fieldset disabled={busy} className="space-y-5 border-t border-gray-200 pt-5"><legend className="font-serif text-2xl">House guide</legend>
        {hostawayGuideSections.map(([title, instructions]) => <div key={`hostaway-${title}`} className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-4"><p className="text-sm font-medium">{title}{sourceBadge}</p><p className="mt-3 whitespace-pre-line text-sm leading-6 text-gray-600">{instructions}</p></div>)}
        {hostawayGuideSections.length ? <p className="text-xs text-gray-500">Additional RestNest sections</p> : null}
        <p className="text-sm text-gray-500">Create a guide card for equipment, coffee, BBQ or parking. Use House essentials for topics such as garbage and recycling. Select Arrival or Departure for their popups; departure steps become a guest checklist. Add only instructions verified for this home.</p>
        {draft.sections.map((section, index) => <HomeGuideSectionEditor key={section.id} section={section} index={index} onUploadingChange={setPhotoUploading} onChange={updated => setDraft(current => ({ ...current, sections: current.sections.map(item => item.id === section.id ? updated : item) }))} onRemove={() => setDraft({ ...draft, sections: draft.sections.filter(item => item.id !== section.id) })} />)}
        <button type="button" disabled={draft.sections.length >= 20} className={secondary} onClick={() => setDraft({ ...draft, sections: [...draft.sections, { id: crypto.randomUUID(), title: '', instructions: '' }] })}><Plus size={15} className="mr-2 inline" />Add section</button>
      </fieldset>
    </form>
    <section className="mt-7 border-t border-gray-200 pt-6"><h3 className="font-serif text-2xl"><MapPin size={18} className="mr-2 inline text-[#344054]" />Local guide</h3><p className="mt-3 text-sm leading-6 text-gray-500">{dirty ? 'Save changes to this home before editing local selections.' : 'Selections are shared by all homes assigned to this area.'}</p>
      <div className="my-4 space-y-2">{selections.filter(item => item.area_id === saved.area_id).map(item => <div key={item.id} className="flex items-center justify-between gap-3 border-b border-gray-200 py-3"><span className="text-sm">{item.title}</span><button type="button" className={secondary} disabled={busy || dirty} aria-label={`Edit selection: ${item.title}`} onClick={() => setLocalDraft(item)}>Edit</button></div>)}</div>
      <button type="button" className={secondary} disabled={busy || dirty || !saved.area_id} onClick={() => setLocalDraft({ id: crypto.randomUUID(), area_id: saved.area_id!, title: '', description: '', category: 'restaurants', url: null, sort_order: selections.filter(item => item.area_id === saved.area_id).length })}>Add local selection</button>
      {localDraft ? <form onSubmit={saveLocal} className="mt-5 space-y-4 rounded-xl bg-[#f3f4f6] p-4">
        <label className="block text-sm">Selection name<input required maxLength={120} className={field} value={localDraft.title} onChange={event => setLocalDraft({ ...localDraft, title: event.target.value })} /></label>
        <label className="block text-sm">Category<select className={field} value={localDraft.category} onChange={event => setLocalDraft({ ...localDraft, category: event.target.value as Selection['category'] })}>{['restaurants','activities','essentials'].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="block text-sm">Description<textarea maxLength={1000} rows={3} className={field} value={localDraft.description} onChange={event => setLocalDraft({ ...localDraft, description: event.target.value })} /></label>
        <label className="block text-sm">Website<input type="url" className={field} value={localDraft.url ?? ''} onChange={event => setLocalDraft({ ...localDraft, url: event.target.value })} /></label>
        <GuidePhotoField value={localDraft.image_url ?? ''} onChange={image_url => setLocalDraft(current => current ? { ...current, image_url } : null)} onBusyChange={setPhotoUploading} />
        <label className="block text-sm">Photo description<input maxLength={240} className={field} value={localDraft.image_alt ?? ''} onChange={event => setLocalDraft({ ...localDraft, image_alt: event.target.value })} /></label>
        {localDraft.image_url && /^https:\/\//i.test(localDraft.image_url) ? <img src={localDraft.image_url} alt={localDraft.image_alt || localDraft.title || 'Recommendation photo preview'} className="aspect-[2/1] w-full object-cover" /> : null}
        <div className="flex gap-3"><button type="button" className={secondary} disabled={photoUploading} onClick={() => setLocalDraft(null)}>Cancel selection</button><button disabled={busy || dirty || photoUploading} className="rounded-lg bg-[#344054] px-4 py-2 text-sm text-white">Save selection</button></div>
      </form> : null}
      <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); if (!areaName.trim() || dirty) return; void run(async () => { const area = await onAreaAdd(areaName); setDraft({ ...draft, area_id: area.id }); setAreaName(''); }, 'Area created. Save the home to assign it.'); }}><label className="flex-1 text-sm">New shared area<input required maxLength={80} className={field} value={areaName} onChange={event => setAreaName(event.target.value)} /></label><button className={secondary} disabled={busy || dirty}>Add area</button></form>
    </section>
    {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}{notice ? <p role="status" className="mt-4 text-sm text-gray-600">{notice}</p> : null}
    <div className="mt-6 flex justify-end gap-3 border-t border-gray-200 pt-5"><button type="button" className={secondary} disabled={busy || photoUploading} onClick={onClose}>{dirty ? 'Cancel' : 'Close'}</button><button type="submit" form="home-form" disabled={busy || photoUploading} className="rounded-lg bg-[#344054] px-5 py-3 text-sm font-semibold text-white">Save home</button></div>
  </dialog>;
}
