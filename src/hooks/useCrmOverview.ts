import { useCallback, useEffect, useState } from 'react';
import { crmErrorText, getCrmOverview } from '@/lib/crm/api';
import type { CrmOverview } from '@/lib/crm/types';

/**
 * The Sales overview feed behind GET /crm/overview.
 *
 * One fetch per city selection: the Worker aggregates from the rows it can already
 * scope, so the SPA never recomputes a metric — there is one definition of
 * "working toward a sale" and it is not duplicated here. `refreshAfter` is a bump
 * counter a caller increments after a write (a stage change, a note) so the numbers
 * on the page catch up with the row it just changed.
 */
export function useCrmOverview(city: string | null, refreshAfter = 0) {
  const [overview, setOverview] = useState<CrmOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const key = city ?? '';

  const fetchOverview = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setOverview(await getCrmOverview({ city: key || null }));
    } catch (err) {
      setError(crmErrorText(err));
    } finally {
      setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview, refreshAfter]);

  return { overview, loading, error, refetch: fetchOverview };
}
