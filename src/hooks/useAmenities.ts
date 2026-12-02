import { useState, useEffect } from 'react';
import { supabase, Amenity } from '@/lib/supabase';
import { fetchAdminAmenities, restnestAdminEnabled } from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

export function useAmenities() {
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchAmenities = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        const rows = (await fetchAdminAmenities()) as Amenity[];
        setAmenities(
          rows
            .filter((amenity) => amenity.is_active !== false && Number(amenity.is_active) !== 0)
            .sort((a, b) => {
              const category = String(a.category ?? '').localeCompare(String(b.category ?? ''));
              if (category !== 0) return category;
              return Number(a.display_order ?? 0) - Number(b.display_order ?? 0);
            }),
        );
        return;
      }

      const { data, error } = await supabase
        .from('amenities')
        .select('*')
        .eq('is_active', true)
        .order('category', { ascending: true })
        .order('display_order', { ascending: true });

      if (error) throw error;
      setAmenities(data || []);
    } catch (err) {
      console.error('Error fetching amenities:', err);
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAmenities();
  }, []);

  useAdminChanges(['amenities'], fetchAmenities);

  return { amenities, loading, error, refetch: fetchAmenities };
}
