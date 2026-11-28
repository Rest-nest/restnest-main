import { useState, useEffect } from 'react';
import { supabase, Amenity } from '@/lib/supabase';

export function useAmenities() {
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    fetchAmenities();
  }, []);

  const fetchAmenities = async () => {
    try {
      setLoading(true);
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

  return { amenities, loading, error, refetch: fetchAmenities };
}
