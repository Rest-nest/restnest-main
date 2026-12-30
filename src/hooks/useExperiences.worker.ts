import { useState, useEffect } from 'react';
import { subscribeToChanges } from '@/lib/restnest-realtime';
import { supabase, Experience } from '@/lib/supabase';

export function useExperiences() {
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchExperiences = async () => {
    try {
      setLoading(true);
      if (!supabase) {
        // TODO: port to /admin/rows/experiences + experience_images (RN-D3).
        throw new Error('Experiences still read from Supabase, which is not configured');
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

    // experiences + experience_images changes both trigger a refetch.
    const unsubscribe = subscribeToChanges({
      channel: 'experiences_changes',
      tables: ['experiences', 'experience_images'],
      onChange: () => {
        void fetchExperiences();
      },
    });

    return unsubscribe;
  }, []);

  return { experiences, loading, error, refetch: fetchExperiences };
}