import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchAdminCounts, restnestAdminEnabled } from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

interface AdminCounts {
  properties: number;
  owners: number;
  guests: number;
  bookings: number;
}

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

  const fetchCounts = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setCounts(await fetchAdminCounts());
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        setCounts(DEFAULT_COUNTS);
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

      if (firstError) throw firstError;

      setCounts({
        properties: propertiesResult.count ?? 0,
        owners: ownersResult.count ?? 0,
        guests: guestsResult.count ?? 0,
        bookings: bookingsResult.count ?? 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch counts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void fetchCounts();
  }, [enabled]);

  useAdminChanges(['properties', 'owners', 'guests', 'bookings'], fetchCounts, enabled);

  return { counts, loading, error };
}
