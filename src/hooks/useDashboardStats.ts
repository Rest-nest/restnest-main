import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchAdminRows, restnestAdminEnabled } from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

export function useDashboardStats() {
  const [stats, setStats] = useState({
    monthlyBookings: 0,
    bookingsGrowth: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboardStats = async () => {
    try {
      setLoading(true);
      setError(null);

      let allInquiries: Array<{ created_at: string }> = [];

      if (restnestAdminEnabled()) {
        const page = await fetchAdminRows<{ created_at: string; type?: string }>('inquiries', { limit: 500 });
        allInquiries = page.rows.filter((inquiry) => inquiry.type === 'booking');
      } else {
        const { data, error: inquiriesError } = await supabase
          .from('inquiries')
          .select(`
            *,
            properties (
              title
            )
          `)
          .eq('type', 'booking');

        if (inquiriesError) throw inquiriesError;
        allInquiries = data ?? [];
      }

      // Count total bookings (show all-time instead of monthly)
      const totalBookings = allInquiries.length;

      // Count bookings from last 30 days for growth calculation
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const sixtyDaysAgo = new Date();
      sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

      let recentBookings = 0;
      let previousPeriodBookings = 0;

      allInquiries.forEach(inquiry => {
        const createdAt = new Date(inquiry.created_at);
        if (createdAt >= thirtyDaysAgo) {
          recentBookings++;
        } else if (createdAt >= sixtyDaysAgo && createdAt < thirtyDaysAgo) {
          previousPeriodBookings++;
        }
      });

      const bookingsGrowth = previousPeriodBookings > 0
        ? ((recentBookings - previousPeriodBookings) / previousPeriodBookings) * 100
        : recentBookings > 0 ? 100 : 0;

      setStats({
        monthlyBookings: totalBookings, // Show total instead of monthly
        bookingsGrowth,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch dashboard stats');
      console.error('Dashboard stats error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
  }, []);

  useAdminChanges(['inquiries'], fetchDashboardStats);

  return { stats, loading, error };
}
