import { FormEvent, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { parseGuestPolicy, type GuestAccessPolicy } from '../../../restnest-nextjs/src/lib/guest-portal/policy-values';

const INITIAL_POLICY: GuestAccessPolicy = { address_hours: 24, guide_hours: null, door_hours: 24, checkout_hours: 0 };
const field = 'mt-2 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#667085]';
export function GuestPortalSettings({ preview }: { preview: boolean }) {
  const [policy, setPolicy] = useState<GuestAccessPolicy>(INITIAL_POLICY);
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(preview);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const enabled = import.meta.env.VITE_ENABLE_GUEST_PORTAL_SETTINGS === 'true';
  useEffect(() => {
    setNotice(''); setError(''); setPolicy(INITIAL_POLICY); setLoaded(preview);
    if (preview || !enabled) return;
    let cancelled = false;
    setBusy(true);
    Promise.resolve(supabase.from('guest_portal_settings').select('address_hours,guide_hours,door_hours,checkout_hours,updated_at').eq('id', 1).single())
      .then(({ data, error: failure }) => {
        if (cancelled) return;
        const parsed = parseGuestPolicy(data);
        if (failure || !parsed) { setError('Settings could not be loaded. Please refresh and try again.'); return; }
        setPolicy({ ...parsed, address_hours: parsed.address_hours ?? 24, guide_hours: null }); setVersion(data.updated_at); setLoaded(true);
      }).catch(() => { if (!cancelled) setError('Settings could not be loaded.'); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [preview, enabled]);

  async function save(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    const parsed = parseGuestPolicy({ ...policy, guide_hours: null });
    if (!parsed) { setError('Use whole hours within the displayed limits.'); return; }
    if (preview) { setNotice('Settings saved for this preview.'); return; }
    if (!loaded || !enabled) return;
    setBusy(true);
    try {
      const { data, error: failure } = await supabase.from('guest_portal_settings').update(parsed)
        .eq('id', 1).eq('updated_at', version).select('updated_at').maybeSingle();
      if (failure) throw failure;
      if (!data) { setLoaded(false); throw new Error('Settings changed in another session. Reopen Settings before saving.'); }
      setVersion(data.updated_at); setNotice('Settings saved successfully.');
    } catch (cause) { setError(cause instanceof Error && cause.message.startsWith('Settings changed') ? cause.message : 'Settings could not be saved.'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6">
    <section className="restnest-card p-6 md:p-8">
      <div className="flex items-start gap-3"><ShieldCheck className="mt-1 text-[#344054]" aria-hidden="true" /><div><h2>Guest access windows</h2><p className="mt-2 text-sm leading-6 text-gray-500">{preview ? 'These settings apply to the sample bookings in this preview.' : 'Set when guests can access their stay details. Account history remains accessible after checkout.'}</p></div></div>
      <form onSubmit={save} className="mt-6 space-y-6">
        <div className="grid gap-6 md:grid-cols-2">
          <label className="block text-sm font-medium">Address opens before check-in (hours)<input required disabled={busy || !loaded} type="number" min={0} max={720} step={1} className={field} value={policy.address_hours == null || Number.isNaN(policy.address_hours) ? '' : policy.address_hours} onChange={event => setPolicy({ ...policy, address_hours: event.target.value === '' ? NaN : Number(event.target.value) })} /></label>
          <label className="block text-sm font-medium">Door code opens before check-in (hours)<input required disabled={busy || !loaded} type="number" min={0} max={168} step={1} className={field} value={Number.isNaN(policy.door_hours) ? '' : policy.door_hours} onChange={event => setPolicy({ ...policy, door_hours: event.target.value === '' ? NaN : Number(event.target.value) })} /></label>
          <label className="block text-sm font-medium">Sensitive details close after checkout (hours)<input required disabled={busy || !loaded} type="number" min={0} max={24} step={1} className={field} value={Number.isNaN(policy.checkout_hours) ? '' : policy.checkout_hours} onChange={event => setPolicy({ ...policy, checkout_hours: event.target.value === '' ? NaN : Number(event.target.value) })} /></label>
        </div>
        <button type="submit" disabled={busy || !loaded} className="bg-[#344054] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save settings'}</button>
        {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
        {notice ? <p role="status" className="text-sm text-gray-600">{notice}</p> : null}
        {!preview && !enabled ? <p className="text-sm text-gray-500">Settings are currently unavailable.</p> : null}
      </form>
    </section>
  </div>;
}
