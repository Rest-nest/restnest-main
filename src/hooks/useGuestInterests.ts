import { useState, useEffect, useRef } from 'react';
import { supabase, type GuestInterest, isSupabaseMigrationComplete } from '@/lib/supabase';
import {
  createAdminRow,
  deleteAdminRow,
  fetchAdminProperties,
  fetchAdminRows,
  restnestAdminEnabled,
  updateAdminRow,
} from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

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

function cleanValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

export function useGuestInterests() {
  const [interests, setInterests] = useState<GuestInterestWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const fetchInterests = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        const [page, guestsPage, properties] = await Promise.all([
          fetchAdminRows<Record<string, any>>('guest_interests', { limit: 500 }),
          fetchAdminRows<Record<string, any>>('guests', { limit: 500 }),
          fetchAdminProperties(),
        ]);
        const guests = new Map(guestsPage.rows.map((guest) => [guest.id, guest]));
        const propertyById = new Map(properties.map((property) => [property.id, property]));
        setInterests(page.rows.map((row) => {
          const guest = row.guest_id ? guests.get(row.guest_id) : undefined;
          const property = row.fulfilled_by_property_id
            ? propertyById.get(row.fulfilled_by_property_id)
            : undefined;
          return {
            ...row,
            guest: guest
              ? {
                  id: guest.id,
                  first_name: guest.first_name,
                  last_name: guest.last_name,
                  email: guest.email,
                }
              : undefined,
            property: property
              ? { id: property.id, title: property.title, location: property.location }
              : undefined,
          };
        }) as GuestInterestWithDetails[]);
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

      // Fetch guest interests from the appropriate source
      let data: any[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: direct query
        const { data: supaData, error } = await supabase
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
        data = supaData || [];
      } else {
        // D1/Worker mode: proxy through API
        const resp = await fetch('/api/admin/guest_interests', {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch guest interests');
        data = await resp.json();
      }

      // Transform data with guest/property details
      const transformed = (data || []).map((row: any) => {
        const guest = row.guest
          ? {
              id: row.guest.id,
              first_name: row.guest.first_name,
              last_name: row.guest.last_name,
              email: row.guest.email,
            }
          : undefined;
        const property = row.property
          ? { id: row.property.id, title: row.property.title, location: row.property.location }
          : undefined;
        return {
          ...row,
          guest,
          property,
        };
      });

      setInterests(transformed as GuestInterestWithDetails[]);
    } catch (err: any) {
      console.error('Error fetching guest interests:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch guest interests');
    } finally {
      setLoading(false);
    }
  };

  const createInterest = async (interestData: Omit<GuestInterest, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      if (restnestAdminEnabled()) {
        const result = await createAdminRow<GuestInterest>('guest_interests', cleanValues(interestData as Record<string, unknown>));
        await fetchInterests();
        return result.row ?? result;
      }

      // D1/Worker mode: create through API
      const resp = await fetch('/api/admin/guest_interests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(interestData),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to create guest interest');

      await fetchInterests();
      return await resp.json();
    } catch (error: any) {
      console.error('Error creating guest interest:', error);
      throw error;
    }
  };

  const updateInterest = async (id: string, updates: Partial<GuestInterest>) => {
    try {
      if (restnestAdminEnabled()) {
        await updateAdminRow('guest_interests', id, cleanValues(updates as Record<string, unknown>));
        await fetchInterests();
        return true;
      }

      // D1/Worker mode: update through API
      const resp = await fetch(`/api/admin/guest_interests/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to update guest interest');

      await fetchInterests();
      return true;
    } catch (error: any) {
      console.error('Error updating guest interest:', error);
      throw error;
    }
  };

  const deleteInterest = async (id: string) => {
    try {
      if (restnestAdminEnabled()) {
        await deleteAdminRow('guest_interests', id);
        await fetchInterests();
        return true;
      }

      // D1/Worker mode: delete through API
      const resp = await fetch(`/api/admin/guest_interests/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to delete guest interest');

      await fetchInterests();
      return true;
    } catch (error: any) {
      console.error('Error deleting guest interest:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchInterests();
  }, []);

  useAdminChanges(['guest_interests'], fetchInterests);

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

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses `isSupabaseMigrationComplete()` to transition from
 * Supabase direct queries to Worker API proxies.
 * 
 * Admin routes: /api/admin/guest_interests, /api/admin/session
 * 
 * After full migration:
 *   - All supabase.from('guest_interests') calls replaced with /api/admin/guest_interests
 *   - Auth uses PBKDF2 D1 sessions (ADR-008)
 */
