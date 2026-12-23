import { useCallback, useEffect, useState } from 'react';
import { crmErrorText, getCrmRouting, setCrmRouting } from '@/lib/crm/api';
import type { CrmRoutingResult } from '@/lib/crm/types';

/**
 * First-call routing behind GET/PUT /admin/crm/routing(/:city).
 *
 * `assign` re-reads the whole routing map after a write instead of patching the
 * cached row: setting a city's first call also auto-assigns that city's queued
 * enquiries Worker-side (setFirstCallStatements), so the waiting counts on the
 * page are no longer true the moment a save succeeds. `savingCity` lets the row
 * that triggered the write show its own spinner while the others stay live.
 */
export function useCrmRouting() {
  const [routing, setRouting] = useState<CrmRoutingResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingCity, setSavingCity] = useState<string | null>(null);

  const fetchRouting = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setRouting(await getCrmRouting());
    } catch (err) {
      setError(crmErrorText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRouting();
  }, [fetchRouting]);

  /** Resolves false when the write failed; `error` then carries the reason. */
  const assign = useCallback(
    async (city: string, agentId: string | null) => {
      try {
        setSavingCity(city);
        setError(null);
        await setCrmRouting(city, agentId);
        await fetchRouting();
        return true;
      } catch (err) {
        setError(crmErrorText(err));
        return false;
      } finally {
        setSavingCity(null);
      }
    },
    [fetchRouting],
  );

  return { routing, loading, error, refetch: fetchRouting, assign, savingCity };
}
