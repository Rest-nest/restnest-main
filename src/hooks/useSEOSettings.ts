import { useState, useEffect } from 'react';
import { supabase, SEOSetting, isSupabaseMigrationComplete } from '@/lib/supabase';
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

      // Verify authentication — during migration, check both Supabase and Worker mode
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
        return;
      }

      // Fetch SEO settings from the appropriate source
      let data: SEOSetting[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: direct query
        const { data: supaData, error } = await supabase
          .from('seo_settings')
          .select('*')
          .order('created_at', { ascending: false });

        if (error) throw error;
        data = supaData || [];
      } else {
        // D1/Worker mode: proxy through API
        const resp = await fetch('/api/admin/seo_settings', {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch SEO settings');
        data = await resp.json();
      }

      setSEOSettings(data);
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

      // D1/Worker mode: save through API
      const resp = await fetch('/api/admin/seo_settings', {
        method: setting.id ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(setting),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to save SEO setting');

      await fetchSEOSettings();
      return true;
    } catch (err: any) {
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

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses `isSupabaseMigrationComplete()` to transition from
 * Supabase direct queries to Worker API proxies.
 * 
 * Admin routes: /api/admin/seo_settings, /api/admin/session
 * 
 * After full migration:
 *   - All supabase.from('seo_settings') calls replaced with /api/admin/seo_settings
 *   - Auth uses PBKDF2 D1 sessions (ADR-008)
 */
