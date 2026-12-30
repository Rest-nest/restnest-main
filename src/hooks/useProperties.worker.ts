import { useState, useEffect, useRef } from 'react';
import { supabase, Property, isSupabaseMigrationComplete } from '@/lib/supabase';
import { fetchAdminProperties, restnestAdminEnabled } from '@/lib/restnest-admin';
import { sortByDisplayOrder } from '@/lib/propertyOrder';
import { useAdminChanges } from './useAdminChanges';

// A reorder updates several rows back-to-back; collapse their change events into one refetch
const REALTIME_REFETCH_DELAY_MS = 300;

export function useProperties() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const fetchProperties = async () => {
    try {
      // Only show the full loader on first load; later refetches update the list in place
      if (!hasLoadedRef.current) setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setProperties(sortByDisplayOrder((await fetchAdminProperties()) as Property[]));
        return;
      }

      // Verify authentication — during migration, check both Supabase and Worker mode
      let user: any = null;

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: verify via Supabase auth
        const { data: { user: supaUser } } = await supabase.auth.getUser();
        user = supaUser;
      } else {
          // D1/PBKDF2 mode: verify session via Worker API
        const res = await fetch('/api/admin/session', { credentials: 'include' });
        const adminData = await res.json();
        user = adminData.user;
      }

      if (!user) {
        setError('Authentication required');
        setProperties([]);
        setLoading(false);
        return;
      }

      // Fetch properties from the appropriate source
      let data: Property[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: query directly from Supabase
        const { data: supaData, error } = await supabase
          .from('properties')
          .select(`
            *,
            property_images (*)
          `)
          .order('display_order', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false });

        if (error) throw error;
        data = supaData || [];
      } else {
          // D1 mode: query through Worker API
        const resp = await fetch('/api/properties', {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch properties');
        data = await resp.json();
      }

      // The website treats 0 / null display_order as "unordered" (shown last) — mirror that exactly
      setProperties(sortByDisplayOrder(data));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch properties');
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProperties();
  }, []);

  useAdminChanges(['properties', 'property_images'], fetchProperties);

  return { properties, loading, error, refetch: fetchProperties };
}

export function useProperty(id: string) {
  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProperty = async () => {
    setLoading(true);
    setError(null);

    try {
      if (restnestAdminEnabled()) {
        const rows = (await fetchAdminProperties()) as Property[];
        const match = rows.find((row) => row.id === id) ?? null;
        setProperty(match);
        if (!match) setError('Property not found');
        return;
      }

      // Verify authentication — during migration, check both modes
      let user: any = null;

      if (isSupabaseMigrationComplete()) {
        const { data: { user: supaUser } } = await supabase.auth.getUser();
        user = supaUser;
      } else {
        const res = await fetch('/api/admin/session', { credentials: 'include' });
        const adminData = await res.json();
        user = adminData.user;
      }

      if (!user) {
        setError('Authentication required');
        setProperty(null);
        return;
      }

      // Fetch property from the appropriate source
      let data: any = null;

      if (isSupabaseMigrationComplete()) {
        const { data: supaData, error } = await supabase
          .from('properties')
          .select('*')
          .eq('id', id)
          .single();

        if (error) {
          console.error('Error fetching property:', error);
          setError(error.message);
        } else {
          setProperty(supaData);
        }
      } else {
        // D1 mode: query through Worker API
        const resp = await fetch(`/api/properties/${id}`, {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch property');
        data = await resp.json();
        setProperty(data);
      }
    } catch (err) {
      console.error('Error:', err);
      setError('Failed to fetch property');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchProperty();
    }
  }, [id]);

  return { property, loading, error, refetch: fetchProperty };
}

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses a feature-flag pattern `isSupabaseMigrationComplete()` to
 * gradually transition from Supabase to D1/Worker API mode.
 * 
 * After full migration:
 *   - isSupabaseMigrationComplete() should return false
 *   - All supabase.auth.getUser() calls should be replaced with Worker session validation
 *   - All supabase.from() calls should be replaced with /api/ endpoint calls
 *   - VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY should be removed from .env*
 */
