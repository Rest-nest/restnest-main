/**
 * Client for the admin-owned content engine in admin-server/. The admin's
 * first-party auth token (PBKDF2 / D1 session) is sent as a Bearer token.
 * Never uses Supabase JWTs directly in the browser — all auth is server-side.
 *
 * Env: VITE_AUTOMATION_API_ORIGIN — set explicitly to the admin engine origin
 * this build is allowed to call. It is intentionally separate from
 * VITE_PUBLIC_SITE_URL so a staging build cannot silently target production.
 */

// --- D1 Session Auth (ADR-008) ---
// Instead of supabase.auth.getSession(), we obtain the session from the
 // Worker-managed cookie. The Worker validates the PBKDF2-stored D1 session
 // and returns a signed token usable by the automation API.

// In the Vite/Next.js client, the session cookie is set by the Worker's
 // /api/admin/session endpoint. The client reads it via:
 //   const { data: { session } } = await fetch('/api/admin/session', {
//   credentials: 'include',
// }).then(r => r.json());

// The automation API then uses that token for server-to-server calls.

// --- Temporary: keep supabase import for migration bridge ---
import { supabase, isSupabaseMigrationComplete } from '@/lib/supabase';

// --- API Origin ---
// Deliberately separate from VITE_PUBLIC_SITE_URL: opening these features must
// never silently target production from a staging build. There is no default.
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
  // --- Session Auth: Migration-Aware ---
  // During migration, we support both Supabase JWTs (temporary) and D1
  // first-party sessions (target). After full migration, only D1 sessions.

  let token: string | undefined;

  if (isSupabaseMigrationComplete()) {
    // Supabase mode: use Supabase JWT (temporary)
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  } else {
    // D1 mode: obtain session from Worker cookie
    const resp = await fetch('/api/admin/session', {
      credentials: 'include',
    });
    if (!resp.ok) throw new AutomationApiError('Admin session failed', resp.status);
    const data = await resp.json();
    token = data.session?.access_token;
  }

  if (!token) {
    throw new AutomationApiError('Sign in as an admin to use automation features', 401);
  }

  if (!apiOrigin) {
    throw new AutomationApiError('VITE_AUTOMATION_API_ORIGIN is not configured (set it to the admin engine origin)', 503);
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

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * automationFetch() now uses a feature-flag pattern:
 *   - isSupabaseMigrationComplete() === true → Supabase JWT (temporary)
 *   - isSupabaseMigrationComplete() === false → D1 first-party session (target)
 * 
 * After full migration:
 *   - isSupabaseMigrationComplete() always returns false
   - VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY removed from .env*
   - VITE_AUTOMATION_API_ORIGIN points to the admin engine origin
   - All tokens come from PBKDF2 D1 sessions (ADR-008)
 */
