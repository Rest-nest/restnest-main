import { useState, useEffect } from 'react';
import { supabase, type Booking } from '../lib/supabase';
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

export function useBookings() {
  const [bookings, setBookings] = useState<BookingWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBookings = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setBookings((await fetchAdminBookingsAll()) as BookingWithDetails[]);
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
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

      setBookings(data || []);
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
      if (restnestAdminEnabled()) {
        await updateAdminRow('bookings', id, cleanValues(updates as Record<string, unknown>));
        await fetchBookings();
        return true;
      }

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
      if (restnestAdminEnabled()) {
        await deleteAdminRow('bookings', id);
        await fetchBookings();
        return true;
      }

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
