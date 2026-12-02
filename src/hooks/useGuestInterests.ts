import { useState, useEffect } from 'react';
import { supabase, type GuestInterest } from '../lib/supabase';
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
      if (restnestAdminEnabled()) {
        const result = await createAdminRow<GuestInterest>('guest_interests', cleanValues(interestData as Record<string, unknown>));
        await fetchInterests();
        return result.row ?? result;
      }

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
      if (restnestAdminEnabled()) {
        await updateAdminRow('guest_interests', id, cleanValues(updates as Record<string, unknown>));
        await fetchInterests();
        return true;
      }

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
      if (restnestAdminEnabled()) {
        await deleteAdminRow('guest_interests', id);
        await fetchInterests();
        return true;
      }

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
