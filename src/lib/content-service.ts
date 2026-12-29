import { supabase } from './supabase';
import {
  requestWorker, restnestAdminEnabled, restnestFetch, RestnestApiError,
  type WorkerSessionUser, type CrmIdentity,
} from './restnest-admin';

// A separate origin keeps the rest of the dashboard on Supabase. Never pass a
// Supabase token to an arbitrary configured URL or the staging Worker.
const configured = import.meta.env.VITE_CONTENT_API_ORIGIN?.trim().replace(/\/+$/, '');
export const hybridMode = Boolean(configured) && !restnestAdminEnabled();
export const contentEnabled = () => hybridMode || restnestAdminEnabled();

function origin() {
  if (configured !== 'https://content.restnest.ca' &&
      !(import.meta.env.DEV && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(configured))) {
    throw new Error('Invalid content service origin');
  }
  return configured;
}

type Identity = { user: WorkerSessionUser | null; crm?: CrmIdentity };
let pending: Promise<Identity> | undefined;

// Always verify the current account before showing either panel. The cookie
// may belong to a previous Supabase login on this browser.
async function session(): Promise<Identity> {
  const current = (await supabase?.auth.getSession())?.data.session;
  if (!current) throw new RestnestApiError('Sign in required', 401);
  const url = origin();
  const me = () => requestWorker<Identity>(url, '/auth/me');
  let identity = await me().catch(error => {
    if (error instanceof RestnestApiError && error.status === 401) return null;
    throw error;
  });
  if (identity?.user?.id !== current.user.id) {
    await requestWorker(url, '/auth/bridge', {
      method: 'POST', body: JSON.stringify({ supabaseToken: current.access_token }),
    });
    identity = await me();
  }
  if (identity?.user?.id !== current.user.id ||
      (await supabase?.auth.getSession())?.data.session?.user.id !== current.user.id) {
    throw new RestnestApiError('Content session mismatch', 403);
  }
  return identity;
}

export async function contentIdentity(): Promise<Identity> {
  if (!hybridMode) return restnestFetch<Identity>('/auth/me');
  pending ??= session().finally(() => { pending = undefined; });
  return pending;
}

export async function contentFetch<T>(path: string, init?: RequestInit): Promise<T> {
  if (!hybridMode) return restnestFetch<T>(path, init);
  try {
    return await requestWorker<T>(origin(), path, init);
  } catch (error) {
    if (!(error instanceof RestnestApiError) || error.status !== 401) throw error;
    await contentIdentity();
    return requestWorker<T>(origin(), path, init);
  }
}

export async function endContentSession() {
  if (hybridMode) await requestWorker(origin(), '/auth/logout', { method: 'POST', signal: AbortSignal.timeout(4000) });
}
