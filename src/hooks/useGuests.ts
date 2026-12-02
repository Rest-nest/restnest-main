import { useState, useEffect } from 'react';
import { supabase, type Guest } from '../lib/supabase';
import {
  createAdminRow,
  deleteAdminRow,
  fetchAdminRows,
  restnestAdminEnabled,
  updateAdminRow,
} from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

function cleanValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

async function fetchAllGuests(): Promise<Guest[]> {
  const rows: Guest[] = [];
  const pageSize = 500;
  for (let offset = 0; offset <= 100000; offset += pageSize) {
    const page = await fetchAdminRows<Guest>('guests', { limit: pageSize, offset });
    rows.push(...page.rows);
    if (page.rows.length < pageSize) break;
  }
  return rows;
}

export function useGuests() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchGuests = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setGuests(await fetchAllGuests());
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        return;
      }

      const { data, error } = await supabase
        .from('guests')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      setGuests(data || []);
    } catch (err: any) {
      console.error('Error fetching guests:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch guests');
    } finally {
      setLoading(false);
    }
  };

  const createGuest = async (guestData: Omit<Guest, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      if (restnestAdminEnabled()) {
        const result = await createAdminRow<Guest>('guests', cleanValues(guestData as Record<string, unknown>));
        await fetchGuests();
        return result.row ?? result;
      }

      const clean = cleanValues(guestData as Record<string, unknown>);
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
      if (restnestAdminEnabled()) {
        await updateAdminRow('guests', id, cleanValues(updates as Record<string, unknown>));
        await fetchGuests();
        return true;
      }

      const clean = cleanValues(updates as Record<string, unknown>);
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
      if (restnestAdminEnabled()) {
        await deleteAdminRow('guests', id);
        await fetchGuests();
        return true;
      }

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
  }, []);

  useAdminChanges(['guests'], fetchGuests);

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
