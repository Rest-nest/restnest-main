import { useEffect, useRef } from 'react';
import { subscribeToChanges } from '@/lib/restnest-realtime';

/**
 * Refetch trigger for admin data.
 *
 * Supabase Realtime cannot observe D1. `subscribeToChanges` polls
 * `/admin/changes` with a cursor in Worker mode and keeps the existing
 * `postgres_changes` subscription in Supabase mode, so both backends behave the
 * same and a null Supabase client can never throw here.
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

    return subscribeToChanges({
      channel: `admin_changes_${tableKey}_${channelId.current}`,
      tables: tableKey.split(','),
      onChange: () => onChangeRef.current(),
    });
    // tableKey is the stable identity of the tables array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, tableKey]);
}
