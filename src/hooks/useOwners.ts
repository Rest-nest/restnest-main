import { useState, useEffect } from 'react';
import { supabase, type Owner } from '../lib/supabase';

export function useOwners() {
  const [owners, setOwners] = useState<Owner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOwners = async () => {
    try {
      setLoading(true);
      setError(null);

      // Check authentication
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        return;
      }

      // Fetch all owners
      const { data, error } = await supabase
        .from('owners')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      setOwners(data || []);
    } catch (err: any) {
      console.error('Error fetching owners:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch owners');
    } finally {
      setLoading(false);
    }
  };

  const createOwner = async (ownerData: Omit<Owner, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      const clean = Object.fromEntries(Object.entries(ownerData).filter(([, v]) => v !== undefined));
      const { data, error } = await supabase
        .from('owners')
        .insert([clean])
        .select()
        .single();

      if (error) throw error;

      await fetchOwners();
      return data;
    } catch (error: any) {
      console.error('Error creating owner:', error);
      throw error;
    }
  };

  const updateOwner = async (id: string, updates: Partial<Owner>) => {
    try {
      const clean = Object.fromEntries(Object.entries(updates).filter(([, v]) => v !== undefined));
      const { error } = await supabase
        .from('owners')
        .update(clean)
        .eq('id', id);

      if (error) throw error;

      await fetchOwners();
      return true;
    } catch (error: any) {
      console.error('Error updating owner:', error);
      throw error;
    }
  };

  const deleteOwner = async (id: string) => {
    try {
      const { error } = await supabase
        .from('owners')
        .delete()
        .eq('id', id);

      if (error) throw error;

      await fetchOwners();
      return true;
    } catch (error: any) {
      console.error('Error deleting owner:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchOwners();

    // Real-time subscription
    const subscription = supabase
      .channel('owners_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'owners' }, () => {
        fetchOwners();
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  return {
    owners,
    loading,
    error,
    refetch: fetchOwners,
    createOwner,
    updateOwner,
    deleteOwner
  };
}
