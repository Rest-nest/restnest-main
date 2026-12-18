import { useCallback, useEffect, useState } from 'react';
import { crmErrorText, getCrmClient, getCrmClientActivities } from '@/lib/crm/api';
import type { CrmActivity, CrmClient } from '@/lib/crm/types';

/**
 * One CRM client plus its activity history.
 *
 * Activities come from /crm/clients/:id/activities (Worker mode) — the generic
 * useActivities hook goes through /admin/rows/, which agents cannot call, and
 * its Activity type predates the CRM entity/activity values.
 *
 * setClient is exposed so the detail view can swap in the fresh row a mutation
 * returns (new revision, stamped workflow) without a full refetch.
 */
export function useCrmClient(id: string | null) {
  const [client, setClient] = useState<CrmClient | null>(null);
  const [activities, setActivities] = useState<CrmActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) {
      setClient(null);
      setActivities([]);
      setError(null);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const [nextClient, nextActivities] = await Promise.all([
        getCrmClient(id),
        getCrmClientActivities(id),
      ]);
      setClient(nextClient);
      setActivities(nextActivities);
    } catch (err) {
      setError(crmErrorText(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  return { client, activities, loading, error, refetch: load, setClient };
}