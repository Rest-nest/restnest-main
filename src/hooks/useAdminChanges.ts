import { useEffect, useRef } from 'react';
import { restnestAdminEnabled, restnestApiOrigin } from '@/lib/restnest-admin';
import { startAdminPolling } from '@/lib/restnest-poll';
import { supabase } from '@/lib/supabase';

/**
 * Refetch trigger for admin data.
 *
 * Supabase Realtime cannot observe D1. In Worker mode this polls
 * `/admin/changes` with a cursor; in Supabase mode it keeps the existing
 * `postgres_changes` subscriptions so both backends behave the same.
 */
export function useAdminChanges(
  tables: string[],
  onChange: () => void,
  enabled = true,
) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const channelId = useRef(Math.random().toString(36).slice(2));
  const tableKey = tables.join(',');

  useEffect(() => {
    if (!enabled || tables.length === 0) return;

    if (restnestAdminEnabled()) {
      const origin = restnestApiOrigin();
      if (!origin) return;
      const stop = startAdminPolling({
        origin,
        tables,
        onChange: () => onChangeRef.current(),
        onError: (error) => console.warn('RestNest change polling failed', error),
      });
      return stop;
    }

    const channel = supabase.channel(`admin_changes_${tableKey}_${channelId.current}`);
    for (const table of tables) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => onChangeRef.current(),
      );
    }
    const subscription = channel.subscribe();

    return () => {
      subscription.unsubscribe();
    };
    // tableKey is the stable identity of the tables array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, tableKey]);
}
