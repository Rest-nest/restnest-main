import { useEffect, useState } from 'react';
import { fetchAdminCounts, restnestAdminEnabled } from '@/lib/restnest-admin';
import { subscribeToChanges } from '@/lib/restnest-realtime';
import { supabase } from '@/lib/supabase';

interface AdminCounts {
  properties: number;
  owners: number;
  guests: number;
  bookings: number;
}

const COUNT_TABLES = ['properties', 'owners', 'guests', 'bookings'];

const DEFAULT_COUNTS: AdminCounts = {
  properties: 0,
  owners: 0,
  guests: 0,
  bookings: 0,
};

export function useAdminCounts(enabled = true) {
  const [counts, setCounts] = useState<AdminCounts>(DEFAULT_COUNTS);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    let isActive = true;

    const fetchCounts = async () => {
      try {
        setLoading(true);
        setError(null);

        // Worker mode: /admin/counts already runs the four COUNT(*) queries
        // server-side and rejects non-admins, so no client-side auth probe.
        if (restnestAdminEnabled()) {
          const data = await fetchAdminCounts();
          if (isActive) {
            setCounts({
              properties: data.properties ?? 0,
              owners: data.owners ?? 0,
              guests: data.guests ?? 0,
              bookings: data.bookings ?? 0,
            });
          }
          return;
        }

        if (!supabase) {
          if (isActive) setError('No data backend is configured');
          return;
        }

        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          if (isActive) {
            setError('Authentication required');
            setCounts(DEFAULT_COUNTS);
          }
          return;
        }

        const [
          propertiesResult,
          ownersResult,
          guestsResult,
          bookingsResult,
        ] = await Promise.all([
          supabase.from('properties').select('*', { count: 'exact', head: true }),
          supabase.from('owners').select('*', { count: 'exact', head: true }),
          supabase.from('guests').select('*', { count: 'exact', head: true }),
          supabase.from('bookings').select('*', { count: 'exact', head: true }),
        ]);

        const firstError =
          propertiesResult.error ||
          ownersResult.error ||
          guestsResult.error ||
          bookingsResult.error;

        if (firstError) {
          throw firstError;
        }

        if (isActive) {
          setCounts({
            properties: propertiesResult.count ?? 0,
            owners: ownersResult.count ?? 0,
            guests: guestsResult.count ?? 0,
            bookings: bookingsResult.count ?? 0,
          });
        }
      } catch (err) {
        if (isActive) {
          setError(err instanceof Error ? err.message : 'Failed to fetch counts');
        }
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    };

    void fetchCounts();

    const unsubscribe = subscribeToChanges({
      channel: 'admin_counts_changes',
      tables: COUNT_TABLES,
      onChange: () => void fetchCounts(),
    });

    return () => {
      isActive = false;
      unsubscribe();
    };
  }, [enabled]);

  return { counts, loading, error };
}
