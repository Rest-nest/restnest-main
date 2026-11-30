import { useState, useEffect } from 'react';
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

export function useBookings() {
  const [bookings, setBookings] = useState<BookingWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBookings = async () => {
    try {
      setLoading(true);
      setError(null);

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
        fetchBookings();
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, []);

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
