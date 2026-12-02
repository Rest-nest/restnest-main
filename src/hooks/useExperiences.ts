import { useState, useEffect } from 'react';
import { supabase, Experience } from '@/lib/supabase';
import { fetchAdminExperiences, restnestAdminEnabled } from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

export function useExperiences() {
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchExperiences = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setExperiences((await fetchAdminExperiences()) as Experience[]);
        return;
      }

      const { data, error } = await supabase
        .from('experiences')
        .select(`
          *,
          experience_images (*)
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setExperiences(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch experiences');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExperiences();
  }, []);

  useAdminChanges(['experiences', 'experience_images'], fetchExperiences);

  return { experiences, loading, error, refetch: fetchExperiences };
}
