import type { GuideSection } from '../../../restnest-nextjs/src/lib/guest-portal/guide-sections';

const field = 'mt-2 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#ac9576]';

export function HomeGuideSectionEditor({ section, index, onChange, onRemove }: {
  section: GuideSection; index: number; onChange: (section: GuideSection) => void; onRemove: () => void;
}) {
  return <div className="space-y-4 rounded-xl border border-gray-200 p-4">
    <label className="block text-sm">Section title {index + 1}<input required maxLength={120} className={field} value={section.title} onChange={event => onChange({ ...section, title: event.target.value })} /></label>
    <label className="block text-sm">Display as<select className={field} value={section.kind || 'guide'} onChange={event => onChange({ ...section, kind: event.target.value as GuideSection['kind'] })}><option value="guide">Guide card with Open guide</option><option value="essential">House essentials expandable section</option><option value="arrival">Arrival instructions popup</option><option value="departure">Departure checklist popup</option></select></label>
    <label className="block text-sm">Instructions<textarea rows={3} maxLength={4000} className={field} value={section.instructions} onChange={event => onChange({ ...section, instructions: event.target.value })} /></label>
    <label className="block text-sm">Property photo URL (optional)<input type="url" pattern="https://.*" maxLength={2000} placeholder="https://" className={field} value={section.imageUrl || ''} onChange={event => onChange({ ...section, imageUrl: event.target.value })} /><span className="mt-1 block text-xs text-gray-500">Use a photo of the actual equipment or area in this home.</span></label>
    <label className="block text-sm">Photo description<input maxLength={240} className={field} value={section.imageAlt || ''} onChange={event => onChange({ ...section, imageAlt: event.target.value })} /></label>
    {section.imageUrl?.startsWith('https://') ? <img src={section.imageUrl} alt={section.imageAlt || section.title || 'Guide photo preview'} className="max-h-52 w-full object-cover" /> : null}
    <label className="block text-sm">Step-by-step instructions<textarea rows={4} className={field} value={(section.steps || []).join('\n')} onChange={event => onChange({ ...section, steps: event.target.value.split('\n') })} /><span className="mt-1 block text-xs text-gray-500">One step per line. Up to 20 steps, 500 characters each.</span></label>
    <label className="block text-sm">Video walkthrough URL (optional)<input type="url" pattern="https://.*" maxLength={2000} placeholder="https://" className={field} value={section.videoUrl || ''} onChange={event => onChange({ ...section, videoUrl: event.target.value })} /><span className="mt-1 block text-xs text-gray-500">Direct MP4 links play inside the guide. Other video links open in a new tab.</span></label>
    <button type="button" className="rounded-lg border border-gray-300 px-4 py-2 text-sm" aria-label={`Remove section ${index + 1}`} onClick={onRemove}>Remove section</button>
  </div>;
}
