// Content-service client for the production admin SPA.
//
// The prod panel authenticates against Supabase, but the Content Automation
// section talks to the RestNest D1 Worker on its own host. The base is pinned
// to https://content.restnest.ca (bound to the Worker in the phase-7 DNS step)
// rather than window.location.origin, because admin.restnest.ca serves only
// the static SPA and proxies no Worker routes.
//
// The Worker's own first-party cookie is the credential: login happens against
// the Worker (/auth/login) and every call here goes out with
// credentials: 'include'. admin.restnest.ca and content.restnest.ca are
// sibling subdomains, so the Worker's SameSite session cookie is sent on these
// calls, and the Worker's CORS allowlist (ALLOWED_ORIGINS=https://admin.restnest.ca)
// echoes the origin with Access-Control-Allow-Credentials.
//
// Deliberately smaller than the staging port of this file: no /admin/rows
// CRUD, no parseJsonArray, no admin-user management. The prod Blog section and
// dashboard stats keep reading Supabase (D-020), so nothing else in this tree
// needs the Worker transport yet.

import { supabase } from './supabase';

const API_ORIGIN = (import.meta.env.VITE_RESTNEST_API_ORIGIN || 'https://content.restnest.ca').replace(/\/+$/, '');

export class RestnestApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'RestnestApiError';
    this.status = status;
  }
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    return data?.error || data?.message || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

export async function restnestFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body) headers['Content-Type'] = 'application/json';
  const options: RequestInit = {
    ...init,
    credentials: 'include',
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  };
  let response = await fetch(`${API_ORIGIN}${path}`, options);
  // An expired Worker session self-heals: bridge once from the Supabase
  // session and retry. The bridge route itself never re-bridges.
  if (response.status === 401 && path !== '/auth/bridge' && (await ensurePanelSession())) {
    response = await fetch(`${API_ORIGIN}${path}`, options);
  }
  if (!response.ok) throw new RestnestApiError(await errorMessage(response), response.status);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface WorkerSessionUser {
  id: string;
  email?: string | null;
  role?: string | null;
  is_admin?: boolean;
}

export async function workerMe(): Promise<WorkerSessionUser | null> {
  try {
    const data = await restnestFetch<{ user: WorkerSessionUser }>('/auth/me');
    return data.user;
  } catch (error) {
    // Not signed in to the content service (or the session expired) — not an
    // error for the gate, just the signed-out state. Transport failures still
    // throw so the gate can show the unreachable state.
    if (error instanceof RestnestApiError && error.status === 401) return null;
    throw error;
  }
}

export async function workerLogin(email: string, password: string): Promise<void> {
  await restnestFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function workerLogout(): Promise<void> {
  await restnestFetch('/auth/logout', { method: 'POST' });
}

// --- Supabase session bridge (D-023) ----------------------------------------
// The Content Studio session is derived from the admin SPA's Supabase session:
// the panel sends the Supabase access token to /auth/bridge, the Worker
// verifies it server-side against Supabase Auth and mints the Worker session
// cookie. The card that used to collect a separate panel password is gone.

let bridgePromise: Promise<boolean> | null = null;

// One in-flight bridge shared by every concurrent call that hit a 401.
export async function ensurePanelSession(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;
    if (!bridgePromise) {
      bridgePromise = restnestFetch('/auth/bridge', {
        method: 'POST',
        body: JSON.stringify({ supabaseToken: data.session.access_token }),
      })
        .then(() => true)
        .catch(() => false)
        .finally(() => {
          bridgePromise = null;
        });
    }
    return await bridgePromise;
  } catch {
    return false;
  }
}

// --- added by the Owner CRM port (D-024) -------------------------------------
// The CRM data layer asks one question before it talks to the Worker at all: is this
// build pointed at a Worker? In production the answer is always yes, because API_ORIGIN
// above defaults to the content Worker host; the function exists so the copied module
// behaves exactly as it does in the staging lineage instead of being edited to fit.
export function restnestAdminEnabled(): boolean {
  return true;
}

/** Owner CRM identity carried by /auth/me as a sibling of `user` (Worker mode only). */
export interface CrmIdentity {
  agentId?: string | null;
  cities?: string[] | null;
}

/**
 * Read the CRM identity for the current Worker session without changing workerMe(),
 * which ContentAutomationManager already depends on. CrmAccessGate consumes this.
 */
export async function crmSessionIdentity(): Promise<CrmIdentity | null> {
  try {
    const data = await restnestFetch<{ crm?: CrmIdentity | null }>('/auth/me');
    return data?.crm ?? null;
  } catch {
    return null;
  }
}
