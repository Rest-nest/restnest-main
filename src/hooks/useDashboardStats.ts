import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export function useDashboardStats() {
  const [stats, setStats] = useState({
    monthlyBookings: 0,
    bookingsGrowth: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchDashboardStats = async () => {
      try {
        setLoading(true);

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

        // Count total bookings (show all-time instead of monthly)
        const totalBookings = allInquiries?.length || 0;

        // Count bookings from last 30 days for growth calculation
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const sixtyDaysAgo = new Date();
        sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

        let recentBookings = 0;
        let previousPeriodBookings = 0;

        allInquiries?.forEach(inquiry => {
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

    fetchDashboardStats();
  }, []);

  return { stats, loading, error };
}