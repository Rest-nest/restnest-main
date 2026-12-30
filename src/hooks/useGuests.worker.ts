import { useState, useEffect, useRef } from 'react';
import { supabase, type Guest, isSupabaseMigrationComplete } from '@/lib/supabase';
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
    // tags and desired_features are JSON columns in D1; GuestsManager,
    // GuestDetails and GuestForm all iterate them as lists.
    const page = await fetchAdminRows<Guest>('guests', {
      limit: pageSize,
      offset,
      jsonFields: ['tags', 'desired_features'],
    });
    rows.push(...page.rows);
    if (page.rows.length < pageSize) break;
  }
  return rows;
}

export function useGuests() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const fetchGuests = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setGuests(await fetchAllGuests());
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

      // Fetch guests from the appropriate source
      let data: Guest[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: direct query
        const { data: supaData, error } = await supabase
          .from('guests')
          .select('*')
          .order('created_at', { ascending: false });

        if (error) throw error;
        data = supaData || [];
      } else {
        // D1/Worker mode: proxy through API
        const resp = await fetch('/api/admin/guests', {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch guests');
        data = (await resp.json()) || [];
      }

      setGuests(data);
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

      // D1/Worker mode: create through API
      const resp = await fetch('/api/admin/guests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(guestData),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to create guest');

      await fetchGuests();
      return await resp.json();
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

      // D1/Worker mode: update through API
      const resp = await fetch(`/api/admin/guests/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to update guest');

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

      // D1/Worker mode: delete through API
      const resp = await fetch(`/api/admin/guests/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to delete guest');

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

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses `isSupabaseMigrationComplete()` to transition from
 * Supabase direct queries to Worker API proxies.
 * 
 * Admin routes: /api/admin/guests, /api/admin/session
 * 
 * After full migration:
 *   - All supabase.from('guests') calls replaced with /api/admin/guests
 *   - Auth uses PBKDF2 D1 sessions (ADR-008)
 */
