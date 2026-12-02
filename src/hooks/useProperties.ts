import { useState, useEffect, useRef } from 'react';
import { supabase, Property } from '@/lib/supabase';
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

      // Verify authentication (admin only)
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        setProperties([]);
        setLoading(false);
        return;
      }

      // Same order as the public website: display_order (lowest first), then newest
      const { data, error } = await supabase
        .from('properties')
        .select(`
          *,
          property_images (*)
        `)
        .order('display_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false });

      if (error) throw error;
      // The website treats 0 / null display_order as "unordered" (shown last) — mirror that exactly
      setProperties(sortByDisplayOrder(data || []));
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

      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        setError('Authentication required');
        setProperty(null);
        return;
      }

      const { data, error } = await supabase
        .from('properties')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        console.error('Error fetching property:', error);
        setError(error.message);
      } else {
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
