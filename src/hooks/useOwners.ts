import { useState, useEffect } from 'react';
import { supabase, type Owner } from '../lib/supabase';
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

async function fetchAllOwners(): Promise<Owner[]> {
  const rows: Owner[] = [];
  const pageSize = 500;
  for (let offset = 0; offset <= 100000; offset += pageSize) {
    const page = await fetchAdminRows<Owner>('owners', { limit: pageSize, offset });
    rows.push(...page.rows);
    if (page.rows.length < pageSize) break;
  }
  return rows;
}

export function useOwners() {
  const [owners, setOwners] = useState<Owner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOwners = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setOwners(await fetchAllOwners());
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        return;
      }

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
      if (restnestAdminEnabled()) {
        const result = await createAdminRow<Owner>('owners', cleanValues(ownerData as Record<string, unknown>));
        await fetchOwners();
        return result.row ?? result;
      }

      const clean = cleanValues(ownerData as Record<string, unknown>);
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
      if (restnestAdminEnabled()) {
        await updateAdminRow('owners', id, cleanValues(updates as Record<string, unknown>));
        await fetchOwners();
        return true;
      }

      const clean = cleanValues(updates as Record<string, unknown>);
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
      if (restnestAdminEnabled()) {
        await deleteAdminRow('owners', id);
        await fetchOwners();
        return true;
      }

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
  }, []);

  useAdminChanges(['owners'], fetchOwners);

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
