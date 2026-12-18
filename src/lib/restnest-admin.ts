// Admin-side client for the RestNest D1 Worker.
//
// Opt in with VITE_RESTNEST_API_ORIGIN. When it is unset the admin app keeps
// using Supabase, so the existing deployment is unaffected.

// Default to the page's own origin so the admin talks to the Worker through the
// same-origin nginx proxy (first-party cookies, no CORS). Override with
// VITE_RESTNEST_API_ORIGIN to point at a Worker host directly.
const DEFAULT_API_ORIGIN =
  typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://restnest-staging-api.restnest.workers.dev';
const API_ORIGIN = (import.meta.env.VITE_RESTNEST_API_ORIGIN || DEFAULT_API_ORIGIN as string).replace(/\/$/, '');

export function restnestAdminEnabled(): boolean {
  return Boolean(API_ORIGIN);
}

export function restnestApiOrigin(): string | null {
  return API_ORIGIN ?? null;
}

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
  if (!API_ORIGIN) throw new Error('RestNest API origin is not configured');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_ORIGIN}${path}`, {
    ...init,
    credentials: 'include',
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });
  if (!response.ok) throw new RestnestApiError(await errorMessage(response), response.status);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function fetchAllPages<T>(path: string, pageSize = 100): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; offset <= 10000; offset += pageSize) {
    const separator = path.includes('?') ? '&' : '?';
    const data = await restnestFetch<{ rows?: T[] }>(
      `${path}${separator}limit=${pageSize}&offset=${offset}`,
    );
    const page = Array.isArray(data.rows) ? data.rows : [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

export interface CrmIdentity {
  agentId: string | null;
  cities: string[];
}

export interface WorkerSessionUser {
  id: string;
  email?: string | null;
  role?: string | null;
  is_admin?: boolean;
  /** Owner CRM identity from /auth/me's sibling `crm` field (Worker mode only). */
  crm?: CrmIdentity;
}

export async function workerMe(): Promise<WorkerSessionUser | null> {
  try {
    const data = await restnestFetch<{ user: WorkerSessionUser; crm?: CrmIdentity }>('/auth/me');
    // /auth/me answers { user, crm } as siblings; fold crm onto the user so one
    // object carries the whole session identity. A bundle deployed before the CRM
    // leaves crm undefined, which reads as "no CRM access" everywhere downstream.
    return data.user ? { ...data.user, crm: data.crm } : null;
  } catch (error) {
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

export interface AdminRowsResult<T = any> {
  table: string;
  rows: T[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * D1 has no array type, so list columns (blog_posts.tags, experiences.inclusions)
 * are stored as JSON text. `worker/src/row-codec.mjs` parses them on read now, but
 * a Worker bundle deployed before that returns the raw string, and `'[]'.map` is a
 * TypeError that unmounts the whole admin tree. Callers that name their list
 * columns get a value that is always safe to iterate, from either bundle.
 *
 * Anything unparseable becomes an empty list here: the server keeps the legacy
 * text, the client only needs to render or edit a list.
 */
export function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchAdminRows<T = any>(
  table: string,
  options: {
    limit?: number;
    offset?: number;
    order?: string;
    direction?: 'asc' | 'desc';
    /** Columns this table stores as a JSON array; normalized to real arrays. */
    jsonFields?: string[];
  } = {},
): Promise<AdminRowsResult<T>> {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));
  if (options.order) params.set('order', options.order);
  if (options.direction) params.set('direction', options.direction);
  const query = params.toString();
  const page = await restnestFetch<AdminRowsResult<T>>(`/admin/rows/${encodeURIComponent(table)}${query ? `?${query}` : ''}`);
  const fields = options.jsonFields ?? [];
  if (fields.length && Array.isArray(page.rows)) {
    page.rows = page.rows.map((row) => {
      const next: Record<string, unknown> = { ...(row as Record<string, unknown>) };
      for (const field of fields) {
        if (field in next) next[field] = parseJsonArray(next[field]);
      }
      return next as T;
    });
  }
  return page;
}

export function fetchAdminBookings(options: { limit?: number; offset?: number; status?: string; paymentStatus?: string; propertyId?: string } = {}) {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));
  if (options.status) params.set('status', options.status);
  if (options.paymentStatus) params.set('payment_status', options.paymentStatus);
  if (options.propertyId) params.set('property_id', options.propertyId);
  const query = params.toString();
  return restnestFetch<{ rows: any[]; total: number }>(`/admin/bookings${query ? `?${query}` : ''}`);
}

export async function fetchAdminBookingsAll() {
  const rows: any[] = [];
  const pageSize = 500;
  for (let offset = 0; offset <= 100000; offset += pageSize) {
    const page = await fetchAdminBookings({ limit: pageSize, offset });
    rows.push(...page.rows);
    if (page.rows.length < pageSize) break;
  }
  return rows;
}

/**
 * Every row of an admin table, paged. Same shape as fetchAdminBookingsAll, for the
 * generic `/admin/rows/{table}` surface: the Dashboard counts and buckets rows
 * client-side, so it needs the whole table rather than a page of it.
 *
 * The cap is deliberate — a runaway loop in an admin panel is worse than a
 * truncated count, and 100 000 rows is far past anything these tables hold.
 */
export async function fetchAdminRowsAll<T = any>(
  table: string,
  options: { order?: string; direction?: 'asc' | 'desc'; jsonFields?: string[] } = {},
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 500;
  for (let offset = 0; offset <= 100000; offset += pageSize) {
    const page = await fetchAdminRows<T>(table, { limit: pageSize, offset, ...options });
    rows.push(...page.rows);
    if (page.rows.length < pageSize) break;
  }
  return rows;
}

export function fetchAdminInvoices(options: { limit?: number; offset?: number; type?: string; status?: string; ownerId?: string; houseId?: string } = {}) {
  const params = new URLSearchParams();
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));
  if (options.type) params.set('type', options.type);
  if (options.status) params.set('status', options.status);
  if (options.ownerId) params.set('owner_id', options.ownerId);
  if (options.houseId) params.set('house_id', options.houseId);
  const query = params.toString();
  return restnestFetch<{ rows: any[]; total: number }>(`/admin/accounting/invoices${query ? `?${query}` : ''}`);
}

export function fetchAdminReconcile() {
  return restnestFetch<Record<string, any>>('/admin/reconcile');
}

export interface AdminCounts {
  properties: number;
  owners: number;
  guests: number;
  bookings: number;
}

export function fetchAdminCounts() {
  return restnestFetch<AdminCounts>('/admin/counts');
}

export interface AnalyticsRankedItem {
  key: string;
  value: number;
}

/** A ranked group that also carries its own distinct-visitor count. */
export interface AnalyticsGroupItem extends AnalyticsRankedItem {
  visitors: number;
}

export interface AnalyticsOverviewResult {
  range: { startDate: string; endDate: string };
  firstParty: {
    events: number;
    uniqueVisitors: number;
    pageViews: number;
    sessions: number;
    topEvents: AnalyticsRankedItem[];
    topPages: Array<AnalyticsGroupItem & { title: string | null }>;
    sources: AnalyticsRankedItem[];
  };
  /** Country code groups, upper-cased by the Worker. `city` is never collected. */
  countries: AnalyticsGroupItem[];
  daily: Array<{ date: string; views: number; visitors: number }>;
  thirdParty: {
    metrics: Array<{ provider: string; name: string; value: number }>;
    note: string;
  };
  integrations: Array<{
    provider: string;
    status: string;
    last_sync_at: string | null;
    last_success_at: string | null;
    last_error: string | null;
  }>;
  syncJobs: Array<{
    id: string;
    provider: string;
    status: string;
    started_at: string;
    completed_at: string | null;
    last_error: string | null;
  }>;
  meta: {
    generated_at: string;
    window_days: number;
    timezone: string;
    sources: string[];
    unavailable: string[];
    errors: Record<string, string>;
  };
}

/**
 * Admin traffic roll-up, aggregated from page_views and analytics_events in D1.
 * `days` (default 30) or an explicit from/to pair select the window; both are
 * interpreted as UTC calendar days, which is how the Worker buckets them.
 */
export function fetchAdminAnalyticsOverview(options: { days?: number; from?: string; to?: string } = {}) {
  const params = new URLSearchParams();
  if (options.days !== undefined) params.set('days', String(options.days));
  if (options.from) params.set('from', options.from);
  if (options.to) params.set('to', options.to);
  const query = params.toString();
  return restnestFetch<AnalyticsOverviewResult>(`/admin/analytics/overview${query ? `?${query}` : ''}`);
}

export function createAdminRow<T = any>(table: string, values: Record<string, unknown>) {
  return restnestFetch<{ ok: boolean; id: string; row: T | null }>(
    `/admin/rows/${encodeURIComponent(table)}`,
    { method: 'POST', body: JSON.stringify(values) },
  );
}

export function updateAdminRow<T = any>(table: string, id: string, values: Record<string, unknown>) {
  return restnestFetch<{ ok: boolean; id: string; row: T | null }>(
    `/admin/rows/${encodeURIComponent(table)}/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(values) },
  );
}

export function deleteAdminRow(table: string, id: string) {
  return restnestFetch<{ ok: boolean; id: string }>(
    `/admin/rows/${encodeURIComponent(table)}/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}


export function fetchAdminProperties() {
  // /admin/properties, not /api/properties. The public route now filters to
  // published, unhidden rows and public columns (RN-S3), which would have
  // silently emptied the Properties manager of every draft and hidden listing
  // and left the owner/street fields blank. Same { rows } paging contract and
  // the same property_images relation, so only this URL changes.
  return fetchAllPages<any>('/admin/properties?include=images');
}

export function fetchAdminExperiences() {
  return fetchAllPages<any>('/api/experiences?include=images');
}

export function fetchAdminBlogPosts() {
  return fetchAllPages<any>('/api/blog-posts');
}

export function fetchAdminAmenities() {
  return fetchAllPages<any>('/api/amenities');
}

export function fetchAdminChanges(since: string, tables: string[], limit = 200) {
  const params = new URLSearchParams({ since, limit: String(limit) });
  if (tables.length) params.set('tables', tables.join(','));
  return restnestFetch<{
    now: string;
    since: string;
    tables: string[];
    changes: Record<string, Array<{ id: string; updated_at: string }>>;
    counts: Record<string, number>;
    errors: Record<string, string>;
  }>(`/admin/changes?${params.toString()}`);
}


// ============================================
// Admin user management + password reset
// ============================================

export interface AdminUserRow {
  id: string;
  email: string;
  created_at: string | null;
  last_sign_in_at: string | null;
  is_admin: boolean;
  has_password: boolean;
  role: 'admin' | 'super_admin';
}

export interface ResetLink {
  token: string;
  expiresAt: string;
  emailed: boolean;
  resetUrl: string;
}

export function listAdminUsers(): Promise<{ users: AdminUserRow[] }> {
  return restnestFetch<{ users: AdminUserRow[] }>('/admin/users');
}

export function createAdminUser(input: { email: string; password: string; role: 'admin' | 'super_admin' }): Promise<{ user: AdminUserRow }> {
  return restnestFetch<{ user: AdminUserRow }>('/admin/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateAdminUser(
  id: string,
  patch: { email?: string; role?: 'admin' | 'super_admin'; password?: string },
): Promise<{ ok: true }> {
  return restnestFetch<{ ok: true }>(`/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteAdminUser(id: string): Promise<{ ok: true }> {
  return restnestFetch<{ ok: true }>(`/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function adminResetPassword(id: string): Promise<ResetLink> {
  return restnestFetch<ResetLink>(`/admin/users/${encodeURIComponent(id)}/reset-password`, { method: 'POST' });
}

export function requestPasswordReset(email: string): Promise<{ ok: true }> {
  return restnestFetch<{ ok: true }>('/auth/request-reset', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(token: string, password: string): Promise<{ ok: true }> {
  return restnestFetch<{ ok: true }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  });
}
