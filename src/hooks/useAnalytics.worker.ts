import { useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseMigrationComplete } from '@/lib/supabase';
import {
  fetchAdminAnalyticsOverview,
  restnestAdminEnabled,
  type AnalyticsOverviewResult,
} from '@/lib/restnest-admin';

export interface PageViewStats {
  total_views: number;
  unique_visitors: number;
  avg_duration_seconds: number;
}

export interface DailyStats {
  date: string;
  views: number;
  visitors: number;
}

export interface TopPage {
  page_path: string;
  page_title: string | null;
  views: number;
  unique_visitors: number;
  avg_duration: number | null;
}

export interface VisitorLocation {
  country: string | null;
  city: string | null;
  visitors: number;
  views: number;
}

export interface AnalyticsStats {
  overview: {
    totalPageViews: number;
    uniqueVisitors: number;
    avgDuration: number;
    todayViews: number;
    todayVisitors: number;
  };
  dailyStats: DailyStats[];
  topPages: TopPage[];
  visitorLocations: VisitorLocation[];
}

// --- Feature flag: during migration, Supabase mode is supported temporarily ---

/** Local-day bounds, which is what the Supabase branch filters on. */
function endOfToday() {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date;
}

function startOfDaysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days + 1);
  date.setHours(0, 0, 0, 0);
  return date;
}

/**
 * Fetches analytics data from the appropriate source.
 * During migration: Supabase mode (temp). After migration: the legacy
 * `/api/admin/analytics` Next.js route, which no staging deployment serves —
 * Worker builds take the aggregated `/admin/analytics/overview` route in
 * `useAnalytics` instead.
 *
 * `from`/`to` are whole calendar days and replace `days` when both are given.
 */
async function fetchAnalyticsData(days: number = 30, from?: string, to?: string) {
  const range = from && to ? { from, to } : null;

  // During migration, use Supabase (temporary)
  if (isSupabaseMigrationComplete()) {
    // Supabase mode: direct query
    const endDate = range ? new Date(`${range.to}T23:59:59.999`) : endOfToday();
    const startDate = range ? new Date(`${range.from}T00:00:00`) : startOfDaysAgo(days);

    const { data, error } = await supabase
      .from('page_views')
      .select('viewed_at, visitor_id, page_path, page_title, duration_seconds, country, city')
      .gte('viewed_at', startDate.toISOString())
      .lte('viewed_at', endDate.toISOString())
      .order('viewed_at', { ascending: true });

    if (error) throw error;
    return data || [];
  }

  // After migration: Worker API mode
  const params = range ? `from=${range.from}&to=${range.to}` : `days=${days}`;
  const resp = await fetch(`/api/admin/analytics?${params}`, {
    credentials: 'include',
  });

  if (!resp.ok) throw new Error('Failed to fetch analytics');
  return await resp.json();
}

/**
 * Map the Worker's aggregated payload onto the shape this screen renders.
 *
 * The Worker returns counts rather than rows, so a 30-day window costs a few
 * dozen numbers instead of shipping every `page_views` row (staging holds 11,935
 * of them) to the browser to reduce. Two numbers the Supabase path derived from
 * rows cannot be collected from D1 at all and are left empty instead of
 * estimated: the tracker's `page_views` INSERT omits `duration_seconds` and binds
 * `city` to NULL, so `avgDuration` stays 0 — which `formatDuration` renders as
 * "--" — and locations stop at the country.
 *
 * Days here are UTC calendar days, which is how the Worker's `date()` buckets
 * them; the Supabase path used local midnights.
 */
export function overviewToStats(overview: AnalyticsOverviewResult): AnalyticsStats {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const todayBucket = overview.daily.find((day) => day.date === todayUtc);
  return {
    overview: {
      totalPageViews: overview.firstParty.pageViews,
      uniqueVisitors: overview.firstParty.uniqueVisitors,
      avgDuration: 0,
      todayViews: todayBucket?.views ?? 0,
      todayVisitors: todayBucket?.visitors ?? 0,
    },
    dailyStats: overview.daily.map((day) => ({ date: day.date, views: day.views, visitors: day.visitors })),
    topPages: overview.firstParty.topPages.map((page) => ({
      page_path: page.key,
      page_title: page.title,
      views: page.value,
      unique_visitors: page.visitors,
      avg_duration: null,
    })),
    visitorLocations: overview.countries.map((country) => ({
      country: country.key,
      city: null,
      visitors: country.visitors,
      views: country.value,
    })),
  };
}

export function useAnalytics(days: number = 30, customStartDate?: string, customEndDate?: string) {
  const [stats, setStats] = useState<AnalyticsStats>({
    overview: {
      totalPageViews: 0,
      uniqueVisitors: 0,
      avgDuration: 0,
      todayViews: 0,
      todayVisitors: 0,
    },
    dailyStats: [],
    topPages: [],
    visitorLocations: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Worker/D1 mode reads the roll-up endpoint; `fetchAnalyticsData`'s own
      // `/api/admin/analytics` branch is a Next.js route nothing deploys.
      if (restnestAdminEnabled()) {
        const range = customStartDate && customEndDate
          ? { from: customStartDate, to: customEndDate }
          : { days };
        setStats(overviewToStats(await fetchAdminAnalyticsOverview(range)));
        return;
      }

      const data = await fetchAnalyticsData(days, customStartDate, customEndDate);

      // Calculate overview stats
      const views = data || [];
      const totalPageViews = views.length;

      // Unique visitors
      const uniqueVisitorSet = new Set(views.filter(v => v.visitor_id).map(v => v.visitor_id!));
      const uniqueVisitors = uniqueVisitorSet.size;

      // Today's stats
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);

      const todayViews = views.filter(v => new Date(v.viewed_at) >= startOfToday && new Date(v.viewed_at) <= endOfToday);
      const todayVisitors = new Set(todayViews.filter(v => v.visitor_id).map(v => v.visitor_id!)).size;

      // Average duration
      const durationData = views.filter(v => v.duration_seconds !== null && v.duration_seconds !== undefined);
      const avgDuration = durationData.length > 0
        ? durationData.reduce((sum, row) => sum + (row.duration_seconds || 0), 0) / durationData.length
        : 0;

      // Aggregate daily stats
      const dailyStatsMap = new Map<string, { views: number; uniqueVisitorIds: Set<string> }>();
      views.forEach(pv => {
        const dateKey = new Date(pv.viewed_at).toISOString().split('T')[0];
        const existing = dailyStatsMap.get(dateKey) || { views: 0, uniqueVisitorIds: new Set<string>() };
        existing.views += 1;
        if (pv.visitor_id) {
          existing.uniqueVisitorIds.add(pv.visitor_id);
        }
        dailyStatsMap.set(dateKey, existing);
      });

      const dailyStats = Array.from(dailyStatsMap.entries())
        .map(([date, stats]) => ({
          date,
          views: stats.views,
          visitors: stats.uniqueVisitorIds.size,
        }))
        .sort((a, b) => a.date.localeCompare(b.date));

      // Aggregate top pages
      const pagesMap = new Map<string, {
        page_path: string;
        page_title: string | null;
        views: number;
        unique_visitors: Set<string>;
        total_duration: number;
        duration_count: number;
      }>();

      views.forEach(pv => {
        const existing = pagesMap.get(pv.page_path) || {
          page_path: pv.page_path,
          page_title: pv.page_title,
          views: 0,
          unique_visitors: new Set<string>(),
          total_duration: 0,
          duration_count: 0,
        };
        existing.views += 1;
        if (pv.visitor_id) {
          existing.unique_visitors.add(pv.visitor_id);
        }
        if (pv.duration_seconds) {
          existing.total_duration += pv.duration_seconds;
          existing.duration_count += 1;
        }
        pagesMap.set(pv.page_path, existing);
      });

      const topPages = Array.from(pagesMap.values())
        .map(p => ({
          page_path: p.page_path,
          page_title: p.page_title,
          views: p.views,
          unique_visitors: p.unique_visitors.size,
          avg_duration: p.duration_count > 0 ? Math.round(p.total_duration / p.duration_count) : null,
        }))
        .sort((a, b) => b.views - a.views);

      // Aggregate visitor locations
      const locationMap = new Map<string, { country: string; city: string | null; visitors: Set<string>; views: number }>();
      views.forEach(loc => {
        if (!loc.country) return;
        const key = `${loc.country}-${loc.city || 'Unknown'}`;
        const existing = locationMap.get(key) || {
          country: loc.country,
          city: loc.city,
          visitors: new Set<string>(),
          views: 0,
        };
        if (loc.visitor_id) {
          existing.visitors.add(loc.visitor_id);
        }
        existing.views += 1;
        locationMap.set(key, existing);
      });

      const visitorLocations = Array.from(locationMap.values())
        .map(loc => ({
          country: loc.country,
          city: loc.city,
          visitors: loc.visitors.size,
          views: loc.views,
        }))
        .sort((a, b) => b.visitors - a.visitors);

      setStats({
        overview: {
          totalPageViews: totalPageViews,
          uniqueVisitors,
          avgDuration: Math.round(avgDuration),
          todayViews: todayViews.length,
          todayVisitors,
        },
        dailyStats,
        topPages,
        visitorLocations,
      });
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Failed to fetch analytics');
      console.error('Analytics error:', err);
    } finally {
      setLoading(false);
    }
  }, [days, customStartDate, customEndDate]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  return { stats, loading, error, refetch: fetchAnalytics };
}

// Hook for real-time stats (today's numbers)
export function useTodayStats() {
  const [stats, setStats] = useState({
    views: 0,
    visitors: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchTodayStats = async () => {
      try {
        setLoading(true);

        // A one-day window of the same roll-up the rest of the screen uses, so
        // "today" cannot disagree with the chart about what counts as a visitor.
        if (restnestAdminEnabled()) {
          const overview = await fetchAdminAnalyticsOverview({ days: 1 });
          const todayUtc = new Date().toISOString().slice(0, 10);
          const bucket = overview.daily.find((day) => day.date === todayUtc);
          setStats({ views: bucket?.views ?? 0, visitors: bucket?.visitors ?? 0 });
        } else if (isSupabaseMigrationComplete()) {
          // During migration, use Supabase for today stats (temp)
          const startOfToday = new Date();
          startOfToday.setHours(0, 0, 0, 0);

          const { data } = await supabase
            .from('page_views')
            .select('visitor_id')
            .gte('viewed_at', startOfToday.toISOString());

          const views = data?.length || 0;
          const visitors = new Set(data?.map(v => v.visitor_id) || []).size;

          setStats({ views, visitors });
        } else {
          // After migration: Worker API
          const resp = await fetch('/api/admin/analytics/today', {
            credentials: 'include',
          });
          if (!resp.ok) throw new Error('Failed to fetch today stats');
          const result = await resp.json();
          setStats(result);
        }
      } catch (err) {
        console.error('Today stats error:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchTodayStats();

    // Refresh every 30 seconds
    const interval = setInterval(fetchTodayStats, 30000);
    return () => clearInterval(interval);
  }, []);

  return { stats, loading };
}

// Hook to get stats for a specific entity (property, blog, experience)
export function useEntityAnalytics(entityType: 'property' | 'blog' | 'experience', entityId: string) {
  const [stats, setStats] = useState({
    views: 0,
    uniqueVisitors: 0,
    avgDuration: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEntityStats = async () => {
      if (!entityId) {
        setLoading(false);
        return;
      }

      try {
        // During migration: Supabase mode (temp)
        if (isSupabaseMigrationComplete()) {
          setLoading(true);

          const { data } = await supabase
            .from('page_views')
            .select('visitor_id, duration_seconds')
            .eq('entity_type', entityType)
            .eq('entity_id', entityId);

          const views = data?.length || 0;
          const visitors = new Set(data?.map(v => v.visitor_id) || []).size;
          const avgDuration = data && data.length > 0
            ? data.reduce((sum, row) => sum + (row.duration_seconds || 0), 0) / data.length
            : 0;

          setStats({
            views,
            uniqueVisitors: visitors,
            avgDuration: Math.round(avgDuration),
          });
        } else {
          // After migration: Worker API
          const resp = await fetch(`/api/admin/analytics/entity?entity_type=${entityType}&entity_id=${entityId}`, {
            credentials: 'include',
          });
          if (!resp.ok) throw new Error('Failed to fetch entity analytics');
          const result = await resp.json();
          setStats(result);
        }
      } catch (err) {
        console.error('Entity analytics error:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchEntityStats();
  }, [entityType, entityId]);

  return { stats, loading };
}

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * useAnalytics() uses `isSupabaseMigrationComplete()` to transition from
 * Supabase direct queries to Worker API proxies.
 * 
 * Admin routes: `GET /admin/analytics/overview` on the Worker (shipped) is what
 * `useAnalytics` and `useTodayStats` use in D1 builds; the planned
 * `/api/admin/analytics` and `/api/admin/analytics/today` Next routes are not
 * served by any deployment. `/api/admin/analytics/entity`
 * (`useEntityAnalytics`) still has no Worker equivalent, so entity drill-downs
 * stay empty on D1 builds.
 * 
 * Data source: page_views table in D1 (via Worker API)
 * 
 * After full migration:
 *   - isSupabaseMigrationComplete() always returns false
 *   - VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY removed from .env*
 *   - All analytics data comes from D1 page_views table via Worker API
 *   - Auth uses PBKDF2 D1 sessions (ADR-008)
 */
