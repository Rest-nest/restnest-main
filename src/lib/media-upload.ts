// Admin media uploads.
//
// Worker mode (default in the staging admin): POST the file to the RestNest
// Worker's /admin/media endpoint, which stores the bytes in the R2 bucket and
// returns a public URL served by /media on the Worker. The URL is then saved on
// the related record (property image, sleep room, owner document, blog post…).
//
// Legacy mode: when the Worker API is disabled, keep uploading to Supabase
// Storage so the existing deployment is unaffected.
import { RestnestApiError, restnestAdminEnabled, restnestApiOrigin } from './restnest-admin';
import { supabase } from './supabase';

async function uploadToWorker(file: Blob, fileName: string, folder?: string): Promise<string> {
  const origin = restnestApiOrigin();
  if (!origin) throw new Error('RestNest API origin is not configured');
  const form = new FormData();
  form.append('file', new File([file], fileName, { type: file.type || 'application/octet-stream' }));
  if (folder) form.append('folder', folder);
  const response = await fetch(`${origin}/admin/media`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const data = await response.json();
      message = data?.error || data?.message || message;
    } catch {
      // non-JSON error body
    }
    throw new RestnestApiError(message, response.status);
  }
  const data = await response.json();
  const url = data?.object?.public_url;
  if (!url) throw new Error('Upload response did not include a public URL');
  return url;
}

async function uploadToSupabase(file: Blob, fileName: string): Promise<string> {
  if (!supabase) throw new Error('No storage backend is configured');
  const { error } = await supabase.storage.from('stoarge').upload(fileName, file);
  if (error) throw error;
  return supabase.storage.from('stoarge').getPublicUrl(fileName).data.publicUrl;
}

/**
 * Upload a file from an admin form and return the public URL to persist.
 * In Worker mode the object lands in R2 (URL under /media); otherwise the
 * legacy Supabase Storage bucket is used.
 */
export async function uploadMediaFile(file: Blob, fileName: string, folder?: string): Promise<string> {
  if (restnestAdminEnabled()) return uploadToWorker(file, fileName, folder);
  return uploadToSupabase(file, fileName);
}
