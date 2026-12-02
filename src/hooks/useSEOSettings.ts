import { useState, useEffect } from 'react';
import { supabase, SEOSetting } from '@/lib/supabase';
import {
  createAdminRow,
  fetchAdminRows,
  restnestAdminEnabled,
  updateAdminRow,
} from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

function cleanValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

export function useSEOSettings() {
  const [seoSettings, setSEOSettings] = useState<SEOSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSEOSettings = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        const page = await fetchAdminRows<SEOSetting>('seo_settings', { limit: 500 });
        setSEOSettings(page.rows);
        return;
      }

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
      if (restnestAdminEnabled()) {
        if (setting.id) {
          await updateAdminRow('seo_settings', setting.id, cleanValues(setting as Record<string, unknown>));
        } else {
          await createAdminRow('seo_settings', cleanValues(setting as Record<string, unknown>));
        }
        await fetchSEOSettings();
        return true;
      }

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

  useAdminChanges(['seo_settings'], fetchSEOSettings);

  return { seoSettings, loading, error, saveSEOSetting, refetch: fetchSEOSettings };
}
