// Polling replacement for Supabase Realtime.
//
// D1 cannot push postgres_changes events, so clients ask /admin/changes for rows
// updated after a cursor. Pure helpers live in restnest-poll-core.mjs so they
// can be unit tested without a browser.

import { changedTables, nextPollDelay } from './restnest-poll-core.mjs';

export { changedTables, nextPollDelay };

export interface ChangeRow {
  id: string;
  updated_at: string;
}

export interface ChangePayload {
  now?: string;
  since?: string;
  tables?: string[];
  changes?: Record<string, ChangeRow[]>;
  counts?: Record<string, number>;
  errors?: Record<string, string>;
}

export interface StartAdminPollingOptions {
  origin: string;
  since?: string;
  tables?: string[];
  intervalMs?: number;
  onChange: (tables: string[], payload: ChangePayload) => void;
  onError?: (error: unknown) => void;
}

/**
 * Starts cursor polling and returns a stop function.
 * Skips requests while the tab is hidden and backs off on failures.
 */
export function startAdminPolling(options: StartAdminPollingOptions): () => void {
  const intervalMs = options.intervalMs ?? 15000;
  let since = options.since ?? new Date().toISOString();
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  const schedule = (delayMs: number) => {
    if (stopped) return;
    timer = setTimeout(tick, delayMs);
  };

  const tick = async () => {
    if (stopped) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      schedule(intervalMs);
      return;
    }

    controller = new AbortController();
    try {
      const params = new URLSearchParams({ since, limit: '200' });
      if (options.tables?.length) params.set('tables', options.tables.join(','));
      const response = await fetch(`${options.origin.replace(/\/$/, '')}/admin/changes?${params.toString()}`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`changes request failed: ${response.status}`);
      const payload = (await response.json()) as ChangePayload;
      failures = 0;
      since = payload.now ?? since;
      const tables = changedTables(payload);
      if (tables.length) options.onChange(tables, payload);
      schedule(intervalMs);
    } catch (error) {
      if (stopped || (error as { name?: string } | null)?.name === 'AbortError') return;
      failures += 1;
      options.onError?.(error);
      schedule(nextPollDelay(failures, intervalMs));
    }
  };

  schedule(0);

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    controller?.abort();
  };
}
