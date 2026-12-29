import { useCallback, useEffect, useState } from 'react';
import { crmErrorText, listCrmAgents } from '@/lib/crm/api';
import type { CrmAgent } from '@/lib/crm/types';

/**
 * Agent roster for the admin-only surfaces (routing config, future Team UI).
 * A 403 for non-admins reads as an empty roster plus an error message rather
 * than an unhandled rejection.
 */
export function useCrmAgents(enabled = true) {
  const [agents, setAgents] = useState<CrmAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAgents = useCallback(async () => {
    if (!enabled) return;
    try {
      setLoading(true);
      setError(null);
      setAgents(await listCrmAgents());
    } catch (err) {
      setError(crmErrorText(err));
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    fetchAgents();
  }, [fetchAgents]);

  return { agents: enabled ? agents : [], loading: enabled && loading, error, refetch: fetchAgents };
}