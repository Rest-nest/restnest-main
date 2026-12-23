import { useCallback, useEffect, useState } from 'react';
import { crmErrorText, listCrmClients } from '@/lib/crm/api';
import type { CrmClient, CrmClientFilters } from '@/lib/crm/types';

/**
 * CRM client directory behind the Today and Clients views.
 *
 * Filters are serialized into the fetch dependency so an inline filters object
 * (a new identity every render) does not refetch in a loop. City scoping is
 * enforced server-side in Worker mode and admin-equivalent in Supabase mode —
 * the hook never filters by identity itself.
 */
export function useCrmClients(filters: CrmClientFilters = {}) {
  const [clients, setClients] = useState<CrmClient[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const filterKey = JSON.stringify(filters);

  const fetchClients = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await listCrmClients(JSON.parse(filterKey) as CrmClientFilters);
      setClients(result.clients);
      setTotal(result.total);
    } catch (err) {
      setError(crmErrorText(err));
    } finally {
      setLoading(false);
    }
  }, [filterKey]);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  return { clients, total, loading, error, refetch: fetchClients };
}