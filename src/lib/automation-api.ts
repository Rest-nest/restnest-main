/**
 * Client for the server-side automation endpoints hosted by the public
 * Next.js site. The signed-in admin's Supabase access token is sent as a
 * Bearer token; the service-role key never reaches the browser.
 *
 * Env: VITE_AUTOMATION_API_ORIGIN — set explicitly to the Next.js origin this
 * admin build is allowed to call. It is intentionally separate from
 * VITE_PUBLIC_SITE_URL so a staging build cannot silently target production.
 */

import { supabase } from '@/lib/supabase';

// Deliberately separate from VITE_PUBLIC_SITE_URL: opening these features must
// never silently target production from a staging build.
const apiOrigin = (import.meta.env.VITE_AUTOMATION_API_ORIGIN as string | undefined)?.replace(/\/+$/, '');

export class AutomationApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AutomationApiError';
    this.status = status;
  }
}

export async function automationFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!apiOrigin) {
    throw new AutomationApiError('VITE_AUTOMATION_API_ORIGIN is not configured (set it to the staging site URL)', 503);
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new AutomationApiError('Sign in as an admin to use automation features', 401);
  }

  let response: Response;
  try {
    response = await fetch(`${apiOrigin}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new AutomationApiError('Could not reach the automation API', 0);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AutomationApiError(
      typeof payload.error === 'string' ? payload.error : `Automation API returned ${response.status}`,
      response.status
    );
  }
  return payload as T;
}
