import { useId, useState } from 'react';
import { supabase } from '@/lib/supabase';

export function GuidePhotoField({ value, onChange, onBusyChange, inputClassName }: {
  value: string; onChange: (url: string) => void; onBusyChange?: (busy: boolean) => void; inputClassName?: string;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError('Choose a JPG, PNG or WebP image up to 10 MB.'); return;
    }
    setBusy(true); onBusyChange?.(true);
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image processing unavailable');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Image processing failed')), 'image/webp', 0.86));
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Authentication required');
      const key = `${user.id}/${crypto.randomUUID()}.webp`;
      const { error: failure } = await supabase.storage.from('guest-guide-photos').upload(key, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
      if (failure) throw failure;
      onChange(supabase.storage.from('guest-guide-photos').getPublicUrl(key).data.publicUrl);
    } catch {
      setError('The photo could not be uploaded. Check your connection and storage permissions, then try again.');
    } finally { bitmap?.close(); setBusy(false); onBusyChange?.(false); }
  }
  return <div className="space-y-2">
    <label htmlFor={`${id}-file`} className="block text-sm font-medium">Photo</label>
    <input id={`${id}-file`} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ''; }} className="block w-full text-sm file:mr-4 file:rounded-lg file:border file:border-[#ac9576] file:bg-[#f8f6f2] file:px-4 file:py-2 file:text-[#302a25]" />
    <p className="text-xs text-gray-500">JPG, PNG or WebP, up to 10 MB. Save the recommendation or guide after uploading.</p>
    {busy ? <p role="status" className="text-sm text-[#806a4d]">Uploading photo…</p> : null}
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    <label htmlFor={`${id}-url`} className="block text-sm">Or use a photo URL</label>
    <input id={`${id}-url`} type="url" placeholder="https://" disabled={busy} value={value} onChange={event => onChange(event.target.value)} className={inputClassName || "w-full rounded-lg border border-gray-300 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#ac9576]"} />
  </div>;
}
