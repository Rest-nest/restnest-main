import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchAdminRowsAll, restnestAdminEnabled } from '@/lib/restnest-admin';

interface DashboardStats {
  monthlyBookings: number;
  bookingsGrowth: number;
}

interface BookingRow {
  created_at?: string;
  type?: string;
}

/**
 * The card labels this "monthly" and the comment below is honest: it shows the
 * all-time total, with the growth figure comparing the last 30 days to the 30
 * before them. Kept as-is so the number a returning admin sees does not move when
 * the data source does.
 */
function statsFrom(rows: BookingRow[]): DashboardStats {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

  let recentBookings = 0;
  let previousPeriodBookings = 0;

  rows.forEach((inquiry) => {
    const createdAt = new Date(String(inquiry.created_at));
    if (createdAt >= thirtyDaysAgo) {
      recentBookings++;
    } else if (createdAt >= sixtyDaysAgo && createdAt < thirtyDaysAgo) {
      previousPeriodBookings++;
    }
  });

  const bookingsGrowth = previousPeriodBookings > 0
    ? ((recentBookings - previousPeriodBookings) / previousPeriodBookings) * 100
    : recentBookings > 0 ? 100 : 0;

  return { monthlyBookings: rows.length, bookingsGrowth };
}

export function useDashboardStats() {
  const [stats, setStats] = useState<DashboardStats>({
    monthlyBookings: 0,
    bookingsGrowth: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchDashboardStats = async () => {
      try {
        setLoading(true);
        setError(null);

        // Worker mode. `/admin/rows/inquiries` is the same table the Supabase query
        // hit; the type filter moves client-side because that surface has no
        // filter parameter, only paging.
        if (restnestAdminEnabled()) {
          const rows = await fetchAdminRowsAll<BookingRow>('inquiries');
          setStats(statsFrom(rows.filter((row) => row.type === 'booking')));
          return;
        }

        // The staging bundle is built without VITE_SUPABASE_*, so this client is
        // null. Reading .from off it threw inside the try below and the Dashboard
        // logged "Cannot read properties of null (reading 'from')" instead of a
        // reason anyone could act on.
        if (!supabase) {
          setError('No data backend is configured');
          return;
        }

        // Get all booking inquiries
        const { data: allInquiries, error: inquiriesError } = await supabase
          .from('inquiries')
          .select(`
            *,
            properties (
              title
            )
          `)
          .eq('type', 'booking');

        if (inquiriesError) throw inquiriesError;

        setStats(statsFrom(allInquiries ?? []));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch dashboard stats');
        console.error('Dashboard stats error:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardStats();
  }, []);

  return { stats, loading, error };
}
