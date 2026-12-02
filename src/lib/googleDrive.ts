const CLIENT_ID = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID || '';
const SCOPES = 'https://www.googleapis.com/auth/drive.file';
const APP_FOLDER_NAME = 'RestNest Accounting';
const TOKEN_KEY = 'restnest_gdrive_token';

let gisLoaded = false;
let accessToken: string | null = null;

export function isGoogleDriveConfigured(): boolean {
  return Boolean(CLIENT_ID);
}

function getGis(): any {
  return (window as any).google?.accounts?.oauth2;
}

function loadGisScript(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  return new Promise((resolve, reject) => {
    if ((window as any).google?.accounts?.oauth2) {
      gisLoaded = true;
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => { gisLoaded = true; resolve(); };
    s.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.body.appendChild(s);
  });
}

export async function initGoogleDrive(): Promise<boolean> {
  if (!CLIENT_ID) return false;
  try {
    await loadGisScript();
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) accessToken = stored;
    return true;
  } catch {
    return false;
  }
}

export function isConnected(): boolean {
  return !!accessToken;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export async function connect(): Promise<boolean> {
  let gis = getGis();
  if (!gis) {
    await initGoogleDrive();
    gis = getGis();
  }
  if (!CLIENT_ID) return false;
  if (!gis) return false;

  return new Promise((resolve) => {
    let tc: any = null;
    try {
      tc = gis.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: (res: any) => {
          if (res.access_token) {
            accessToken = res.access_token;
            localStorage.setItem(TOKEN_KEY, res.access_token);
            resolve(true);
          } else {
            resolve(false);
          }
        },
        error_callback: (err: any) => {
          console.warn('Google Drive Auth Error or Popup Closed:', err);
          resolve(false);
        }
      });
      tc.requestAccessToken({ prompt: 'consent' });
    } catch {
      resolve(false);
    }
  });
}

export function disconnect(): void {
  if (accessToken) {
    const gis = getGis();
    if (gis?.revoke) {
      try { gis.revoke(accessToken, () => {}); } catch {}
    }
  }
  accessToken = null;
  localStorage.removeItem(TOKEN_KEY);
}

async function driveFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (!accessToken) throw new Error('Google Drive not connected');
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers as Record<string, string>),
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    if (res.status === 401) {
      accessToken = null;
      localStorage.removeItem(TOKEN_KEY);
      throw new Error('Google Drive session expired. Please reconnect.');
    }
    throw new Error(`Google Drive API error (${res.status}): ${body.slice(0, 300)}`);
  }
  return res.json();
}

/** Authenticated call to any Google API with the Drive session (used by the invoice log sheet). */
export const googleApiFetch = driveFetch;

export async function ensureFolder(): Promise<string> {
  const q = encodeURIComponent(
    `name='${APP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const list = await driveFetch<{ files: { id: string }[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`
  );
  if (list.files.length > 0) return list.files[0].id;

  const folder = await driveFetch<{ id: string }>(
    'https://www.googleapis.com/drive/v3/files',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: APP_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );
  return folder.id;
}

export interface DriveFileResult {
  id: string;
  name: string;
  webViewLink: string;
}

export async function uploadFile(
  file: File,
  parentFolderId?: string
): Promise<DriveFileResult> {
  const folderId = parentFolderId || (await ensureFolder());
  const metadata = JSON.stringify({ name: file.name, parents: [folderId] });
  const fd = new FormData();
  fd.append('metadata', new Blob([metadata], { type: 'application/json' }));
  fd.append('file', file);

  return driveFetch<DriveFileResult>(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    { method: 'POST', body: fd }
  );
}

export async function listDriveFiles(): Promise<DriveFileResult[]> {
  const folderId = await ensureFolder();
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const res = await driveFetch<{ files: DriveFileResult[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&orderBy=createdTime desc`
  );
  return res.files || [];
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  await driveFetch<void>(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'DELETE',
  });
}
