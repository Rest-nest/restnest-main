import { useCallback, useEffect, useState } from 'react';
import { crmErrorText, listAdminCrmPhotographers } from '@/lib/crm/api';
import type { CrmPhotographer } from '@/lib/crm/types';

/**
 * The photographer directory for the Team view (admin shape: retired rows
 * included, so an owner can bring someone back instead of re-typing them).
 *
 * Writes stay in the dialogs — this hook owns the read and the refetch, the same
 * split useCrmAgents/useCrmClients use. The directory is Worker-mode only
 * (migration 0013 is D1), so a Supabase-mode session gets the named
 * CrmApiUnsupportedError text in `error` and the section says so.
 */
export function useCrmPhotographers() {
  const [photographers, setPhotographers] = useState<CrmPhotographer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPhotographers = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setPhotographers(await listAdminCrmPhotographers());
    } catch (err) {
      setError(crmErrorText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPhotographers();
  }, [fetchPhotographers]);

  return { photographers, loading, error, refetch: fetchPhotographers };
}
