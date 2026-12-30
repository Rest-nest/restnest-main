import { useState, useEffect } from 'react';
import { supabase, Experience } from '@/lib/supabase';

export function useExperiences() {
  const [experiences, setExperiences] = useState<Experience[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchExperiences = async () => {
    try {
      setLoading(true);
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

    // Set up real-time subscriptions for experiences and experience_images
    const experiencesSubscription = supabase
      .channel('experiences_changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'experiences' },
        () => {
          fetchExperiences();
        }
      )
      .subscribe();

    const imagesSubscription = supabase
      .channel('experience_images_changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'experience_images' },
        () => {
          fetchExperiences();
        }
      )
      .subscribe();

    return () => {
      experiencesSubscription.unsubscribe();
      imagesSubscription.unsubscribe();
    };
  }, []);

  return { experiences, loading, error, refetch: fetchExperiences };
}