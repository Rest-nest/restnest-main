import { useState, useEffect, useRef } from 'react';
import { supabase, type Owner, isSupabaseMigrationComplete } from '@/lib/supabase';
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
  const hasLoadedRef = useRef(false);

  const fetchOwners = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setOwners(await fetchAllOwners());
        return;
      }

      // Verify authentication — during migration, check both Supabase and Worker mode
      let user: any = null;

      if (isSupabaseMigrationComplete()) {
        const { data: { user: supaUser } } = await supabase!.auth.getUser();
        user = supaUser;
      } else {
        const res = await fetch('/api/admin/session', { credentials: 'include' });
        const adminData = await res.json();
        user = adminData.user;
      }

      if (!user) {
        setError('Authentication required');
        return;
      }

      // Fetch owners from the appropriate source
      let data: Owner[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: direct query
        const { data: supaData, error } = await supabase
          .from('owners')
          .select('*')
          .order('created_at', { ascending: false });

        if (error) throw error;
        data = supaData || [];
      } else {
        // D1/Worker mode: proxy through API
        const resp = await fetch('/api/admin/owners', {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch owners');
        data = (await resp.json()) || [];
      }

      setOwners(data);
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

      // D1/Worker mode: create through API
      const resp = await fetch('/api/admin/owners', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(ownerData),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to create owner');

      await fetchOwners();
      return await resp.json();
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

      // D1/Worker mode: update through API
      const resp = await fetch(`/api/admin/owners/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to update owner');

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

      // D1/Worker mode: delete through API
      const resp = await fetch(`/api/admin/owners/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to delete owner');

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

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses `isSupabaseMigrationComplete()` to transition from
 * Supabase direct queries to Worker API proxies.
 * 
 * Admin routes: /api/admin/owners, /api/admin/session
 * 
 * After full migration:
 *   - All supabase.from('owners') calls replaced with /api/admin/owners
 *   - Auth uses PBKDF2 D1 sessions
 */
