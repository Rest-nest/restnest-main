// Change-notification bridge for the admin app.
//
// Supabase Realtime pushes postgres_changes events; D1 cannot, so Worker mode
// polls `/admin/changes` with a cursor instead. The staging bundle is built
// without VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, which makes the client in
// `lib/supabase.ts` null — calling `supabase.channel(...)` directly then throws
// inside useEffect and React unmounts the whole admin tree (blank page).
//
// Every admin subscription goes through this module so the null case degrades
// to "no live refresh" instead of a crash.

import { restnestAdminEnabled, restnestApiOrigin } from './restnest-admin';
import { startAdminPolling } from './restnest-poll';
import { supabase } from './supabase';

export interface SubscribeToChangesOptions {
  /** Supabase channel name; ignored in Worker mode. */
  channel: string;
  /** Tables whose writes should trigger `onChange`. */
  tables: string[];
  onChange: () => void;
}

/**
 * Subscribes to row changes for `tables` and returns an unsubscribe function
 * suitable for a useEffect cleanup.
 */
export function subscribeToChanges(options: SubscribeToChangesOptions): () => void {
  if (options.tables.length === 0) return () => {};

  if (restnestAdminEnabled()) {
    const origin = restnestApiOrigin();
    if (!origin) return () => {};
    return startAdminPolling({
      origin,
      tables: options.tables,
      onChange: options.onChange,
      onError: (error) => console.warn('RestNest change polling failed', error),
    });
  }

  if (!supabase) {
    console.warn(`RestNest realtime unavailable: no backend configured (channel ${options.channel})`);
    return () => {};
  }

  const channel = supabase.channel(options.channel);
  for (const table of options.tables) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, options.onChange);
  }
  const subscription = channel.subscribe();

  return () => subscription.unsubscribe();
}

/** True only when a real Supabase client exists, so callers can skip Supabase-only work. */
export const hasSupabaseClient = Boolean(supabase);
