import { useState, useEffect, useRef } from 'react';
import { supabase, type Booking, isSupabaseMigrationComplete } from '@/lib/supabase';
import {
  createAdminRow,
  deleteAdminRow,
  fetchAdminBookingsAll,
  restnestAdminEnabled,
  updateAdminRow,
} from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

interface BookingWithDetails extends Omit<Booking, 'guest' | 'property'> {
  guest?: {
    first_name: string;
    last_name: string;
    email: string;
    phone?: string;
  };
  property?: {
    id: string;
    title: string;
    location: string;
  };
}

function cleanValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

export function useBookings(refreshWhileVisible = false) {
  const [bookings, setBookings] = useState<BookingWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const fetchBookings = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setBookings((await fetchAdminBookingsAll()) as BookingWithDetails[]);
        return;
      }

      // Verify authentication — during migration, check both Supabase and Worker mode
      let user: any = null;

      if (isSupabaseMigrationComplete()) {
        const { data: { user: supaUser } } = await supabase!.auth.getUser();
        user = supaUser;
      } else {
        const sessionRes = await fetch('/api/admin/session', {
          credentials: 'include',
        });
        const adminData = await sessionRes.json();
        user = adminData.user;
      }

      if (!user) {
        setError('Authentication required');
        return;
      }

      // Fetch bookings from the appropriate source
      let data: any[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: query directly
        const { data: supaData, error } = await supabase
          .from('bookings')
          .select(`
            *,
            guest:guest_id (
              id,
              first_name,
              last_name,
              email,
              phone
            ),
            property:property_id (
              id,
              title,
              location
            )
          `)
          .order('check_in_date', { ascending: false });

        if (error) throw error;
        data = supaData || [];
      } else {
        // D1/Worker mode: proxy through API
        const resp = await fetch('/api/admin/bookings', {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch bookings');
        data = await resp.json();
      }

      // Transform to include guest/property details for the UI
      const transformed = (data || []).map((b: any) => ({
        ...b,
        guest: b.guest
          ? {
              first_name: b.guest.first_name,
              last_name: b.guest.last_name,
              email: b.guest.email,
              phone: b.guest.phone,
            }
          : undefined,
        property: b.property
          ? {
              id: b.property.id,
              title: b.property.title,
              location: b.property.location,
            }
          : undefined,
      }));

      setBookings(transformed as BookingWithDetails[]);
    } catch (err: any) {
      console.error('Error fetching bookings:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch bookings');
    } finally {
      setLoading(false);
    }
  };

  const createBooking = async (bookingData: Omit<Booking, 'id' | 'created_at' | 'updated_at' | 'nights'>) => {
    try {
      if (restnestAdminEnabled()) {
        const result = await createAdminRow<Booking>('bookings', cleanValues(bookingData as Record<string, unknown>));
        await fetchBookings();
        return result.row ?? result;
      }

      // D1/Worker mode: insert through API
      const resp = await fetch('/api/admin/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bookingData),
        credentials: 'include',
      });

      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(`Failed to create booking: ${errText}`);
      }

      await fetchBookings();
      return await resp.json();
    } catch (error: any) {
      console.error('Error creating booking:', error);
      throw error;
    }
  };

  const updateBooking = async (id: string, updates: Partial<Booking>) => {
    try {
      if (restnestAdminEnabled()) {
        await updateAdminRow('bookings', id, cleanValues(updates as Record<string, unknown>));
        await fetchBookings();
        return true;
      }

      // D1/Worker mode: update through API
      const resp = await fetch(`/api/admin/bookings/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to update booking');

      await fetchBookings();
      return true;
    } catch (error: any) {
      console.error('Error updating booking:', error);
      throw error;
    }
  };

  const deleteBooking = async (id: string) => {
    try {
      if (restnestAdminEnabled()) {
        await deleteAdminRow('bookings', id);
        await fetchBookings();
        return true;
      }

      // D1/Worker mode: delete through API
      const resp = await fetch(`/api/admin/bookings/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to delete booking');

      await fetchBookings();
      return true;
    } catch (error: any) {
      console.error('Error deleting booking:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchBookings();
  }, []);

  useAdminChanges(['bookings'], fetchBookings);

  return {
    bookings,
    loading,
    error,
    refetch: fetchBookings,
    createBooking,
    updateBooking,
    deleteBooking
  };
}

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses `isSupabaseMigrationComplete()` to gradually transition
 * from Supabase direct queries to Worker API proxies.
 * 
 * Admin routes used: /api/admin/bookings, /api/admin/session
 * These proxies the Worker, which has D1 bindings and PBKDF2 auth.
 * 
 * After full migration:
 *   - isSupabaseMigrationComplete() returns false
 *   - All supabase.from() calls replaced with /api/ endpoints
 *   - Admin auth uses PBKDF2 D1 sessions (ADR-008)
 */
