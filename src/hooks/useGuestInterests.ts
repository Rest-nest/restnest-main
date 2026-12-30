import { useState, useEffect } from 'react';
import { supabase, type GuestInterest } from '../lib/supabase';

interface GuestInterestWithDetails extends GuestInterest {
  guest?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
  };
  property?: {
    id: string;
    title: string;
    location: string;
  };
}

export function useGuestInterests() {
  const [interests, setInterests] = useState<GuestInterestWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInterests = async () => {
    try {
      setLoading(true);
      setError(null);

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        return;
      }

      const { data, error } = await supabase
        .from('guest_interests')
        .select(`
          *,
          guest:guest_id (
            id,
            first_name,
            last_name,
            email
          ),
          property:fulfilled_by_property_id (
            id,
            title,
            location
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;

      setInterests(data || []);
    } catch (err: any) {
      console.error('Error fetching guest interests:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch guest interests');
    } finally {
      setLoading(false);
    }
  };

  const createInterest = async (interestData: Omit<GuestInterest, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      const { data, error } = await supabase
        .from('guest_interests')
        .insert([interestData])
        .select()
        .single();

      if (error) throw error;

      await fetchInterests();
      return data;
    } catch (error: any) {
      console.error('Error creating guest interest:', error);
      throw error;
    }
  };

  const updateInterest = async (id: string, updates: Partial<GuestInterest>) => {
    try {
      const { error } = await supabase
        .from('guest_interests')
        .update(updates)
        .eq('id', id);

      if (error) throw error;

      await fetchInterests();
      return true;
    } catch (error: any) {
      console.error('Error updating guest interest:', error);
      throw error;
    }
  };

  const deleteInterest = async (id: string) => {
    try {
      const { error } = await supabase
        .from('guest_interests')
        .delete()
        .eq('id', id);

      if (error) throw error;

      await fetchInterests();
      return true;
    } catch (error: any) {
      console.error('Error deleting guest interest:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchInterests();

    const subscription = supabase
      .channel('guest_interests_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guest_interests' }, () => {
        fetchInterests();
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  return {
    interests,
    loading,
    error,
    refetch: fetchInterests,
    createInterest,
    updateInterest,
    deleteInterest
  };
}
