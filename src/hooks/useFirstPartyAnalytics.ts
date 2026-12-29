import { analyticsPages } from '@/lib/analytics-pages';
import { fetchAdminAnalyticsOverview, restnestAdminEnabled } from '@/lib/restnest-admin';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// Worker-only deployments aggregate in D1. Hybrid deployments read the Supabase recorder.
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
    sessions?: number;
    topEvents: AnalyticsRankedItem[];
    topPages: Array<AnalyticsRankedItem & { visitors?: number; title?: string | null }>;
    sources: AnalyticsRankedItem[];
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

interface PageViewRow {
  viewed_at: string;
  visitor_id: string | null;
  session_id: string | null;
  page_path: string;
  page_title: string | null;
  referrer: string | null;
}

interface EventRow {
  event_name: string;
}

// Postgres 42P01 (undefined_table) and PostgREST PGRST205 (the same, as the client surfaces it) are
// the two shapes a missing table arrives as. 42703 covers a table that exists but lacks a column.
const MISSING_SCHEMA_CODES = ['42P01', 'PGRST205', '42703'];

const isMissingSchema = (error: { code?: string; message?: string } | null) => {
  if (!error) return false;
  if (error.code && MISSING_SCHEMA_CODES.includes(error.code)) return true;
  const message = (error.message || '').toLowerCase();
  return message.includes('does not exist') || message.includes('could not find the table');
};

const dayKey = (iso: string) => new Date(iso).toISOString().split('T')[0];

const referrerHost = (referrer: string | null) => {
  if (!referrer) return 'direct';
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
    // A visit that started on this site is not an acquisition source; counting it as one would
    // put restnest.ca at the top of the list and hide where visitors actually came from.
    return host === 'restnest.ca' || host.endsWith('.restnest.ca') ? 'internal' : host;
  } catch {
    return 'direct';
  }
};

const topOf = (counts: Map<string, number>, limit = 10): AnalyticsRankedItem[] =>
  Array.from(counts.entries())
    .map(([key, value]) => ({ key, value }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))
    .slice(0, limit);

export function useFirstPartyAnalytics(days = 30) {
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    const unavailable: string[] = [];
    const errors: Record<string, string> = {};
    const sources: string[] = [];

    const endDate = new Date();
    endDate.setHours(23, 59, 59, 999);
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days + 1);
    startDate.setHours(0, 0, 0, 0);
    const from = startDate.toISOString();
    const to = endDate.toISOString();

    try {
      if (restnestAdminEnabled()) {
        setData(await fetchAdminAnalyticsOverview({ days }));
        return;
      }
      const views = await analyticsPages<PageViewRow>((start, end) => supabase
        .from('page_views')
        .select('viewed_at, visitor_id, session_id, page_path, page_title, referrer')
        .gte('viewed_at', from)
        .lte('viewed_at', to)
        .order('viewed_at').order('id').range(start, end));
      sources.push('page_views');

      const uniqueVisitorIds = new Set<string>();
      const sessionIds = new Set<string>();
      const pageCounts = new Map<string, number>();
      const pageVisitors = new Map<string, Set<string>>();
      const pageTitles = new Map<string, string>();
      const sourceCounts = new Map<string, number>();
      const dailyMap = new Map<string, { views: number; visitors: Set<string> }>();

      views.forEach((row) => {
        if (row.visitor_id) uniqueVisitorIds.add(row.visitor_id);
        if (row.session_id) sessionIds.add(row.session_id);

        pageCounts.set(row.page_path, (pageCounts.get(row.page_path) || 0) + 1);
        if (row.visitor_id) {
          const visitors = pageVisitors.get(row.page_path) || new Set<string>();
          visitors.add(row.visitor_id);
          pageVisitors.set(row.page_path, visitors);
        }
        if (row.page_title && !pageTitles.has(row.page_path)) pageTitles.set(row.page_path, row.page_title);

        const host = referrerHost(row.referrer);
        if (host !== 'internal') sourceCounts.set(host, (sourceCounts.get(host) || 0) + 1);

        const key = dayKey(row.viewed_at);
        const day = dailyMap.get(key) || { views: 0, visitors: new Set<string>() };
        day.views += 1;
        if (row.visitor_id) day.visitors.add(row.visitor_id);
        dailyMap.set(key, day);
      });

      const topPages = topOf(pageCounts).map((item) => ({
        ...item,
        visitors: pageVisitors.get(item.key)?.size || 0,
        title: pageTitles.get(item.key) || null,
      }));

      // Event-level tracking lives in a table this deployment may not have. It is read in its own
      // try so a missing table costs the events card and nothing else.
      let events = 0;
      let topEvents: AnalyticsRankedItem[] = [];
      try {
        const rowsAsEvents = await analyticsPages<EventRow>((start, end) => supabase
          .from('analytics_events')
          .select('event_name')
          .gte('occurred_at', from)
          .lte('occurred_at', to)
          .order('occurred_at').order('id').range(start, end));
        sources.push('analytics_events');
        events = rowsAsEvents.length;
        const eventCounts = new Map<string, number>();
        rowsAsEvents.forEach((row) => {
          if (!row.event_name) return;
          eventCounts.set(row.event_name, (eventCounts.get(row.event_name) || 0) + 1);
        });
        topEvents = topOf(eventCounts, 8);
      } catch (eventError) {
        unavailable.push('analytics_events');
        errors.analytics_events = eventError instanceof Error ? eventError.message : 'unreadable';
      }

      // Provider status and sync history are tables too, and the same rule applies.
      let integrations: AnalyticsOverview['integrations'] = [];
      let syncJobs: AnalyticsOverview['syncJobs'] = [];
      try {
        const { data: integrationRows, error: integrationError } = await supabase
          .from('analytics_integrations')
          .select('provider, status, last_sync_at, last_success_at, last_error')
          .order('provider');
        if (integrationError && isMissingSchema(integrationError)) {
          unavailable.push('analytics_integrations');
        } else if (integrationError) {
          throw integrationError;
        } else {
          sources.push('analytics_integrations');
          integrations = (integrationRows || []) as AnalyticsOverview['integrations'];
        }
      } catch (integrationError) {
        unavailable.push('analytics_integrations');
        errors.analytics_integrations =
          integrationError instanceof Error ? integrationError.message : 'unreadable';
      }

      try {
        const { data: jobRows, error: jobError } = await supabase
          .from('analytics_sync_jobs')
          .select('id, provider, status, started_at, completed_at, last_error')
          .order('started_at', { ascending: false })
          .limit(10);
        if (jobError && isMissingSchema(jobError)) {
          unavailable.push('analytics_sync_jobs');
        } else if (jobError) {
          throw jobError;
        } else {
          sources.push('analytics_sync_jobs');
          syncJobs = (jobRows || []) as AnalyticsOverview['syncJobs'];
        }
      } catch (jobError) {
        unavailable.push('analytics_sync_jobs');
        errors.analytics_sync_jobs = jobError instanceof Error ? jobError.message : 'unreadable';
      }

      setData({
        range: { startDate: from, endDate: to },
        firstParty: {
          events,
          uniqueVisitors: uniqueVisitorIds.size,
          pageViews: views.length,
          sessions: sessionIds.size,
          topEvents,
          topPages,
          sources: topOf(sourceCounts, 8),
        },
        thirdParty: {
          metrics: [],
          note:
            'No GA4, Search Console or Meta metric is stored in this database, so none is shown. Provider ' +
            'numbers stay in their own consoles and are never added to the first-party totals above.',
        },
        integrations,
        syncJobs,
        daily: Array.from(dailyMap.entries())
          .map(([date, day]) => ({ date, views: day.views, visitors: day.visitors.size }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        meta: {
          generated_at: new Date().toISOString(),
          window_days: days,
          timezone: 'browser',
          sources,
          unavailable,
          errors,
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load first-party analytics');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  // There is no roll-up table and no rebuild endpoint on this deployment, so a refresh is a re-read.
  const refresh = useCallback(async () => {
    setBusy('refresh');
    try {
      await load();
    } finally {
      setBusy(null);
    }
  }, [load]);

  // Syncing needs a provider credential and the sync route this deployment never had. Saying so is
  // the accurate result; the alternative is a spinner that resolves to nothing.
  const sync = useCallback(async (provider: 'ga4' | 'gsc' | 'meta') => {
    setError(`${provider.toUpperCase()} sync is not available on this deployment: no sync route and no stored provider credential.`);
  }, []);

  return { data, loading, error, busy, refresh, sync, refetch: load };
}
