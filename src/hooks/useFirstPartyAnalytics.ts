import { useCallback, useEffect, useState } from 'react';
import { automationFetch } from '@/lib/automation-api';

export interface AnalyticsOverview {
  range: { startDate: string; endDate: string };
  firstParty: {
    events: number;
    uniqueVisitors: number;
    pageViews: number;
    topEvents: Array<{ key: string; value: number }>;
    topPages: Array<{ key: string; value: number }>;
    sources: Array<{ key: string; value: number }>;
  };
  thirdParty: {
    metrics: Array<{ provider: string; name: string; value: number }>;
    note: string;
  };
  integrations: Array<{
    provider: string;
    status: string;
    last_sync_at: string | null;
    last_success_at: string | null;
    last_error: string | null;
  }>;
  syncJobs: Array<{
    id: string;
    provider: string;
    status: string;
    started_at: string;
    completed_at: string | null;
    last_error: string | null;
  }>;
}

export function useFirstPartyAnalytics(days = 30) {
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await automationFetch<AnalyticsOverview>(
        `/api/admin/analytics/overview?days=${days}`
      );
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load first-party analytics');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = useCallback(async () => {
    setBusy('refresh');
    try {
      await automationFetch('/api/admin/analytics/refresh', { method: 'POST', body: '{}' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh aggregates');
    } finally {
      setBusy(null);
    }
  }, [load]);

  const sync = useCallback(async (provider: 'ga4' | 'gsc' | 'meta') => {
    setBusy(provider);
    setError(null);
    try {
      await automationFetch('/api/admin/analytics/sync', {
        method: 'POST',
        body: JSON.stringify({ provider }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not sync ${provider}`);
    } finally {
      setBusy(null);
    }
  }, [load]);

  return { data, loading, error, busy, refresh, sync, refetch: load };
}
