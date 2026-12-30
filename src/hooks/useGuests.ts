import { useState, useEffect } from 'react';
import { supabase, type Guest } from '../lib/supabase';

export function useGuests() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchGuests = async () => {
    try {
      setLoading(true);
      setError(null);

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        return;
      }

      const [guestsResult, bookingsResult] = await Promise.all([
        supabase.from('guests').select('*').order('created_at', { ascending: false }),
        supabase.from('bookings').select('guest_id,status,is_cancelled').not('guest_id', 'is', null),
      ]);

      if (guestsResult.error) throw guestsResult.error;
      if (bookingsResult.error) throw bookingsResult.error;

      const bookedGuestIds = new Set(
        (bookingsResult.data || [])
          .filter((booking) => !booking.is_cancelled && booking.status !== 'cancelled' && booking.status !== 'lost')
          .map((booking) => booking.guest_id)
          .filter((id): id is string => Boolean(id)),
      );
      setGuests((guestsResult.data || []).map((guest) => ({
        ...guest,
        booked: bookedGuestIds.has(guest.id),
      })));
    } catch (err: any) {
      console.error('Error fetching guests:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch guests');
    } finally {
      setLoading(false);
    }
  };

  const createGuest = async (guestData: Omit<Guest, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      const clean = Object.fromEntries(Object.entries(guestData).filter(([, v]) => v !== undefined));
      const { data, error } = await supabase
        .from('guests')
        .insert([clean])
        .select()
        .single();

      if (error) throw error;

      await fetchGuests();
      return data;
    } catch (error: any) {
      console.error('Error creating guest:', error);
      throw error;
    }
  };

  const updateGuest = async (id: string, updates: Partial<Guest>) => {
    try {
      const clean = Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined));
      const { error } = await supabase
        .from('guests')
        .update(clean)
        .eq('id', id);

      if (error) throw error;

      await fetchGuests();
      return true;
    } catch (error: any) {
      console.error('Error updating guest:', error);
      throw error;
    }
  };

  const deleteGuest = async (id: string) => {
    try {
      const { error } = await supabase
        .from('guests')
        .delete()
        .eq('id', id);

      if (error) throw error;

      await fetchGuests();
      return true;
    } catch (error: any) {
      console.error('Error deleting guest:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchGuests();

    const subscription = supabase
      .channel('guests_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guests' }, () => {
        fetchGuests();
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  return {
    guests,
    loading,
    error,
    refetch: fetchGuests,
    createGuest,
    updateGuest,
    deleteGuest
  };
}
