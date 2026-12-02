import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase, type Booking } from '../lib/supabase';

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

export function useBookings(refreshWhileVisible = false) {
  const [bookings, setBookings] = useState<BookingWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const fetching = useRef(false);

  const fetchBookings = useCallback(async (background = false) => {
    if (background && fetching.current) return;
    const version = ++requestVersion.current;
    fetching.current = true;
    try {
      if (!background) {
        setLoading(true);
        setError(null);
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (!background && version === requestVersion.current) setError('Authentication required');
        return;
      }

      const { data, error } = await supabase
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

      if (version === requestVersion.current) {
        setBookings(data || []);
        setError(null);
      }
    } catch (err: any) {
      console.error('Error fetching bookings:', err);
      if (!background && version === requestVersion.current) setError(err instanceof Error ? err.message : 'Failed to fetch bookings');
    } finally {
      if (version === requestVersion.current) {
        fetching.current = false;
        if (!background) setLoading(false);
      }
    }
  }, []);

  const createBooking = async (bookingData: Omit<Booking, 'id' | 'created_at' | 'updated_at' | 'nights'>) => {
    try {
      const { data, error } = await supabase
        .from('bookings')
        .insert([bookingData])
        .select()
        .single();

      if (error) throw error;

      await fetchBookings();
      return data;
    } catch (error: any) {
      console.error('Error creating booking:', error);
      throw error;
    }
  };

  const updateBooking = async (id: string, updates: Partial<Booking>) => {
    try {
      const current = bookings.find((booking) => booking.id === id);
      if (current?.managed_by_hostaway) throw new Error('This booking is managed in Hostaway.');
      if (current?.platform === 'restnest_staging' && current.payment_method === 'etransfer')
        throw new Error('Use the e-transfer actions in Guest Portal Bookings.');
      const { error } = await supabase
        .from('bookings')
        .update(updates)
        .eq('id', id);

      if (error) throw error;

      await fetchBookings();
      return true;
    } catch (error: any) {
      console.error('Error updating booking:', error);
      throw error;
    }
  };

  const deleteBooking = async (id: string) => {
    try {
      const current = bookings.find((booking) => booking.id === id);
      if (current?.managed_by_hostaway) throw new Error('This booking is managed in Hostaway.');
      const { error } = await supabase
        .from('bookings')
        .delete()
        .eq('id', id);

      if (error) throw error;

      await fetchBookings();
      return true;
    } catch (error: any) {
      console.error('Error deleting booking:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchBookings();

    const subscription = supabase
      .channel('bookings_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        void fetchBookings();
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchBookings]);

  useEffect(() => {
    if (!refreshWhileVisible) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void fetchBookings(true);
    };
    refresh();
    const timer = window.setInterval(refresh, 10_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [fetchBookings, refreshWhileVisible]);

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
