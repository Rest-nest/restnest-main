import { useState, useEffect } from 'react';
import { supabase, SEOSetting } from '@/lib/supabase';

export function useSEOSettings() {
  const [seoSettings, setSEOSettings] = useState<SEOSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSEOSettings = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('seo_settings')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setSEOSettings(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch SEO settings');
    } finally {
      setLoading(false);
    }
  };

  const saveSEOSetting = async (setting: Partial<SEOSetting>) => {
    try {
      if (setting.id) {
        const { error } = await supabase
          .from('seo_settings')
          .update(setting)
          .eq('id', setting.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('seo_settings')
          .insert([setting]);
        if (error) throw error;
      }
      await fetchSEOSettings();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save SEO setting');
      return false;
    }
  };

  useEffect(() => {
    fetchSEOSettings();
  }, []);

  return { seoSettings, loading, error, saveSEOSetting, refetch: fetchSEOSettings };
}