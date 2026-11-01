import { FormEvent, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface Area { id: string; name: string }
interface Recommendation {
  id: string;
  area_id: string;
  category: 'restaurants' | 'activities' | 'essentials';
  title: string;
  description: string;
  url: string | null;
  image_url: string | null;
  image_alt: string | null;
  sort_order: number;
}
interface PropertyOption { id: string; title: string }
interface Guide {
  property_id: string;
  area_id: string | null;
  address: string;
  check_in_instructions: string;
  check_out_instructions: string;
  house_rules: string;
  wifi_name: string;
  wifi_password: string;
  emergency_contact: string;
}

const emptyGuide = (propertyId: string): Guide => ({
  property_id: propertyId, area_id: null, address: '', check_in_instructions: '',
  check_out_instructions: '', house_rules: '', wifi_name: '', wifi_password: '', emergency_contact: '',
});

export function GuestGuidesManager() {
  const [areas, setAreas] = useState<Area[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [areaId, setAreaId] = useState('');
  const [propertyId, setPropertyId] = useState('');
  const [guideDraft, setGuideDraft] = useState<Guide | null>(null);
  const [areaName, setAreaName] = useState('');
  const [category, setCategory] = useState<Recommendation['category']>('restaurants');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setError('');
    const [areaResult, recommendationResult, propertyResult, guideResult] = await Promise.all([
      supabase.from('guest_guide_areas').select('id,name').order('name'),
      supabase.from('guest_guide_recommendations').select('id,area_id,category,title,description,url,image_url,image_alt,sort_order').order('sort_order'),
      supabase.from('properties').select('id,title').order('title'),
      supabase.from('guest_property_guides').select('property_id,area_id,address,check_in_instructions,check_out_instructions,house_rules,wifi_name,wifi_password,emergency_contact'),
    ]);
    const failure = areaResult.error || recommendationResult.error || propertyResult.error || guideResult.error;
    if (failure) throw failure;
    setAreas((areaResult.data || []) as Area[]);
    setRecommendations((recommendationResult.data || []) as Recommendation[]);
    setProperties((propertyResult.data || []) as PropertyOption[]);
    setGuides((guideResult.data || []) as Guide[]);
    setAreaId(current => current || areaResult.data?.[0]?.id || '');
    setPropertyId(current => current || propertyResult.data?.[0]?.id || '');
  }

  useEffect(() => {
    load().catch(() => setError('Guide tables are unavailable. Apply the guest guide migration to a staging database before using this editor.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (propertyId) setGuideDraft(guides.find(guide => guide.property_id === propertyId) || emptyGuide(propertyId));
  }, [propertyId, guides]);

  async function runSave(action: () => Promise<void>, success: string) {
    setSaving(true); setError(''); setNotice('');
    try {
      await action();
      await load();
      setNotice(success);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save guide content.');
    } finally { setSaving(false); }
  }

  function addArea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = areaName.trim();
    if (!name) return;
    runSave(async () => {
      const { data, error: saveError } = await supabase.from('guest_guide_areas').insert({ name }).select('id').single();
      if (saveError) throw saveError;
      setAreaId(data.id);
      setAreaName('');
    }, 'Area created. Assign it to properties below.');
  }

  function addRecommendation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!areaId || !title.trim()) return;
    const link = url.trim();
    const photo = imageUrl.trim();
    if (photo && !/^https:\/\//i.test(photo)) { setError('Photo links must begin with https://.'); return; }
    if (link && !/^https?:\/\//i.test(link)) { setError('Recommendation links must begin with https:// or http://.'); return; }
    runSave(async () => {
      const values = {
        area_id: areaId, category, title: title.trim(), description: description.trim(),
        url: link || null, image_url: photo || null, image_alt: imageAlt.trim() || null,
        sort_order: editingId ? recommendations.find(item => item.id === editingId)?.sort_order ?? 0 : recommendations.filter(item => item.area_id === areaId).length,
      };
      const { error: saveError } = editingId
        ? await supabase.from('guest_guide_recommendations').update(values).eq('id', editingId)
        : await supabase.from('guest_guide_recommendations').insert(values);
      if (saveError) throw saveError;
      setTitle(''); setDescription(''); setUrl(''); setImageUrl(''); setImageAlt(''); setEditingId(null);
    }, 'Area recommendation saved.');
  }

  function saveGuide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!guideDraft) return;
    runSave(async () => {
      const { error: saveError } = await supabase.from('guest_property_guides').upsert({
        ...guideDraft, updated_at: new Date().toISOString(),
      }, { onConflict: 'property_id' });
      if (saveError) throw saveError;
    }, 'Property guide saved.');
  }

  function removeRecommendation(id: string) {
    if (!window.confirm('Remove this recommendation from the area guide?')) return;
    runSave(async () => {
      const { error: deleteError } = await supabase.from('guest_guide_recommendations').delete().eq('id', id);
      if (deleteError) throw deleteError;
    }, 'Recommendation removed.');
  }

  const visibleRecommendations = recommendations.filter(item => item.area_id === areaId);
  const fieldClass = 'w-full border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#ac9576] focus:outline-none';
  const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-light text-gray-900">Guest guides</h1><p className="mt-1 text-gray-600">Write each area recommendation once, then assign it to property guides.</p></div>
      {loading ? <p role="status">Loading guide content…</p> : null}
      {error ? <p role="alert" className="border-l-2 border-red-600 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p> : null}
      {notice ? <p role="status" className="border-l-2 border-[#ac9576] bg-[#f6f1e9] px-4 py-3 text-sm">{notice}</p> : null}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="restnest-card p-6" aria-labelledby="areas-heading">
          <h2 id="areas-heading" className="text-2xl mb-4">Shared area content</h2>
          <form onSubmit={addArea} className="flex gap-2 mb-5">
            <label className="sr-only" htmlFor="new-guide-area">New area name</label>
            <input id="new-guide-area" className={fieldClass} value={areaName} onChange={event => setAreaName(event.target.value)} maxLength={80} placeholder="New area, e.g. Kelowna" required />
            <button type="submit" disabled={saving} className="restnest-button px-4 whitespace-nowrap">Add area</button>
          </form>
          <label className={labelClass} htmlFor="guide-area">Edit area</label>
          <select id="guide-area" className={fieldClass} value={areaId} onChange={event => { setAreaId(event.target.value); setEditingId(null); setTitle(''); setDescription(''); setUrl(''); setImageUrl(''); setImageAlt(''); }}>
            {areas.length === 0 ? <option value="">Create an area first</option> : null}
            {areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}
          </select>
          <div className="mt-5 space-y-3">
            {visibleRecommendations.map(item => <div key={item.id} className="border border-gray-200 p-3 flex justify-between gap-4">
              <div>{item.image_url ? <img src={item.image_url} alt={item.image_alt || item.title} loading="lazy" className="mb-3 h-28 w-48 object-cover" /> : null}<p className="text-xs uppercase tracking-wide text-[#806a4d]">{item.category}</p><h3 className="font-medium">{item.title}</h3><p className="text-sm text-gray-600">{item.description}</p></div>
              <button type="button" onClick={() => { setEditingId(item.id); setCategory(item.category); setTitle(item.title); setDescription(item.description); setUrl(item.url || ''); setImageUrl(item.image_url || ''); setImageAlt(item.image_alt || ''); }} className="text-sm text-[#806a4d] hover:underline">Edit</button>
              <button type="button" onClick={() => removeRecommendation(item.id)} className="text-sm text-red-700 hover:underline">Remove</button>
            </div>)}
            {areaId && visibleRecommendations.length === 0 ? <p className="text-sm text-gray-500">No recommendations for this area yet.</p> : null}
          </div>
          <form onSubmit={addRecommendation} className="mt-6 border-t border-gray-200 pt-5 space-y-3">
            <h3 className="font-medium">{editingId ? 'Edit recommendation' : 'Add a recommendation'}</h3>
            <div><label className={labelClass} htmlFor="recommendation-category">Category</label><select id="recommendation-category" className={fieldClass} value={category} onChange={event => setCategory(event.target.value as Recommendation['category'])}><option value="restaurants">Restaurants</option><option value="activities">Activities</option><option value="essentials">Essentials</option></select></div>
            <div><label className={labelClass} htmlFor="recommendation-title">Name</label><input id="recommendation-title" className={fieldClass} value={title} onChange={event => setTitle(event.target.value)} maxLength={120} required /></div>
            <div><label className={labelClass} htmlFor="recommendation-description">Description</label><textarea id="recommendation-description" className={fieldClass} rows={3} value={description} onChange={event => setDescription(event.target.value)} maxLength={1000} /></div>
            <div><label className={labelClass} htmlFor="recommendation-url">Website (optional)</label><input id="recommendation-url" className={fieldClass} type="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://" /></div>
            <div><label className={labelClass} htmlFor="recommendation-photo">Photo URL (optional)</label><input id="recommendation-photo" className={fieldClass} type="url" value={imageUrl} onChange={event => setImageUrl(event.target.value)} placeholder="https://" /><p className="mt-1 text-xs text-gray-500">Use a photo of this place that you have permission to display.</p></div>
            <div><label className={labelClass} htmlFor="recommendation-photo-alt">Photo description</label><input id="recommendation-photo-alt" className={fieldClass} value={imageAlt} onChange={event => setImageAlt(event.target.value)} maxLength={240} /></div>
            {/^https:\/\//i.test(imageUrl) ? <img src={imageUrl} alt={imageAlt || title || 'Recommendation photo preview'} className="aspect-[2/1] w-full object-cover" /> : null}
            <button type="submit" disabled={saving || !areaId} className="restnest-button px-4 py-2">{editingId ? 'Save recommendation' : 'Add recommendation'}</button>
            {editingId ? <button type="button" className="ml-3 text-sm" onClick={() => { setEditingId(null); setTitle(''); setDescription(''); setUrl(''); setImageUrl(''); setImageAlt(''); }}>Cancel</button> : null}
          </form>
        </section>
        <section className="restnest-card p-6" aria-labelledby="property-guide-heading">
          <h2 id="property-guide-heading" className="text-2xl mb-4">Property guide</h2>
          <label className={labelClass} htmlFor="guide-property">Property</label>
          <select id="guide-property" className={fieldClass} value={propertyId} onChange={event => setPropertyId(event.target.value)}>
            {properties.map(property => <option key={property.id} value={property.id}>{property.title}</option>)}
          </select>
          {guideDraft ? <form onSubmit={saveGuide} className="mt-5 space-y-4">
            <div><label className={labelClass} htmlFor="property-area">Shared area</label><select id="property-area" className={fieldClass} value={guideDraft.area_id || ''} onChange={event => setGuideDraft({ ...guideDraft, area_id: event.target.value || null })}><option value="">No area assigned</option>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></div>
            {([
              ['address', 'Property address'], ['check_in_instructions', 'Arrival instructions'],
              ['check_out_instructions', 'Checkout instructions'], ['house_rules', 'House rules'],
              ['wifi_name', 'Wi-Fi network'], ['wifi_password', 'Wi-Fi password'],
              ['emergency_contact', 'Emergency contact'],
            ] as const).map(([key, label]) => <div key={key}><label className={labelClass} htmlFor={`guide-${key}`}>{label}</label>{key === 'house_rules' || key.includes('instructions') ? <textarea id={`guide-${key}`} className={fieldClass} rows={3} maxLength={4000} value={guideDraft[key]} onChange={event => setGuideDraft({ ...guideDraft, [key]: event.target.value })} /> : <input id={`guide-${key}`} className={fieldClass} maxLength={500} value={guideDraft[key]} onChange={event => setGuideDraft({ ...guideDraft, [key]: event.target.value })} />}</div>)}
            <button type="submit" disabled={saving} className="restnest-button px-4 py-2">Save property guide</button>
          </form> : <p className="mt-4 text-sm text-gray-500">Select a property to edit its guide.</p>}
        </section>
      </div>
    </div>
  );
}
