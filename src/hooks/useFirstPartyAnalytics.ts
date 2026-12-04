import { useCallback, useEffect, useState } from 'react';
import { automationFetch } from '@/lib/automation-api';
import { fetchAdminAnalyticsOverview, restnestAdminEnabled } from '@/lib/restnest-admin';

export interface AnalyticsRankedItem {
  key: string;
  value: number;
}

export interface AnalyticsOverview {
  range: { startDate: string; endDate: string };
  firstParty: {
    events: number;
    uniqueVisitors: number;
    pageViews: number;
    /** Worker mode only: distinct page-view sessions in the window. */
    sessions?: number;
    topEvents: AnalyticsRankedItem[];
    topPages: Array<AnalyticsRankedItem & { visitors?: number; title?: string | null }>;
    sources: AnalyticsRankedItem[];
  };
  /** Worker mode only: country groups (CF-IPCountry); `city` is never stored. */
  countries?: Array<AnalyticsRankedItem & { visitors?: number }>;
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
  /** Worker mode only: per-day views/visitors and which queries failed. */
  daily?: Array<{ date: string; views: number; visitors: number }>;
  meta?: {
    generated_at: string;
    window_days: number;
    timezone: string;
    sources: string[];
    unavailable: string[];
    errors: Record<string, string>;
  };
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

      if (restnestAdminEnabled()) {
        // GET /admin/analytics/overview aggregates page_views and analytics_events
        // in D1 on request. The legacy path below read /api/admin/analytics/overview,
        // a Supabase-era route nothing serves in this topology.
        setData(await fetchAdminAnalyticsOverview({ days }));
        return;
      }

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
    if (restnestAdminEnabled()) {
      // Nothing is cached or pre-aggregated in Worker mode, so a refresh is a
      // re-read. POST /api/admin/analytics/refresh would rebuild a roll-up table
      // that no longer exists.
      setBusy('refresh');
      try {
        await load();
      } finally {
        setBusy(null);
      }
      return;
    }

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
    if (restnestAdminEnabled()) {
      // Fail with the reason instead of fetching a route that does not exist.
      // No provider credential is configured on the Worker, so there is nothing
      // to sync and no third-party metric to invent.
      setError(`${provider.toUpperCase()} sync is not available on the Worker yet: no provider credential is configured.`);
      return;
    }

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
