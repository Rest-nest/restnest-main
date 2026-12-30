import { useState, useEffect } from 'react';
import { supabase, type Activity, isSupabaseMigrationComplete } from '@/lib/supabase';
import {
  createAdminRow,
  deleteAdminRow,
  fetchAdminRows,
  restnestAdminEnabled,
  updateAdminRow,
} from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

function cleanValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

export function useActivities(entityType?: string, entityId?: string) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchActivities = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        const page = await fetchAdminRows<Activity>('activities', { limit: 500 });
        setActivities(page.rows.filter((activity) => {
          if (entityType && entityId) {
            return activity.entity_type === entityType && activity.entity_id === entityId;
          }
          return entityType ? activity.entity_type === entityType : true;
        }));
        return;
      }

      // Verify authentication — during migration, check both Supabase and Worker mode
      let user: any = null;

      if (isSupabaseMigrationComplete()) {
        const { data: { user: supaUser } } = await supabase!.auth.getUser();
        user = supaUser;
      } else {
        const sessionRes = await fetch('/api/admin/session', {
          credentials: 'include',
        });
        const adminData = await sessionRes.json();
        user = adminData.user;
      }

      if (!user) {
        setError('Authentication required');
        return;
      }

      // Fetch activities from the appropriate source
      let data: Activity[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: direct query
        let query = supabase.from('activities').select('*').order('created_at', { ascending: false });

        if (entityType && entityId) {
          query = query.eq('entity_type', entityType).eq('entity_id', entityId);
        } else if (entityType) {
          query = query.eq('entity_type', entityType);
        }

        const { data: supaData, error } = await query;
        data = supaData || [];
      } else {
        // D1/Worker mode: proxy through API
        let url = '/api/admin/activities';
        if (entityType && entityId) {
          url += `?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`;
        }
        const resp = await fetch(url, {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch activities');
        data = await resp.json();
      }

      setActivities(data);
    } catch (err: any) {
      console.error('Error fetching activities:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch activities');
    } finally {
      setLoading(false);
    }
  };

  const createActivity = async (activityData: Omit<Activity, 'id' | 'created_at'>) => {
    try {
      const payload = {
        ...activityData,
        activity_date: activityData.activity_date || new Date().toISOString(),
      };

      if (restnestAdminEnabled()) {
        const result = await createAdminRow<Activity>('activities', cleanValues(payload as Record<string, unknown>));
        await fetchActivities();
        return result.row ?? result;
      }

      // D1/Worker mode: create through API
      const url = entityType && entityId
        ? `/api/admin/activities?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`
        : '/api/admin/activities';

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to create activity');

      await fetchActivities();
      return await resp.json();
    } catch (error: any) {
      console.error('Error creating activity:', error);
      throw error;
    }
  };

  const updateActivity = async (id: string, updates: Partial<Activity>) => {
    try {
      if (restnestAdminEnabled()) {
        await updateAdminRow('activities', id, cleanValues(updates as Record<string, unknown>));
        await fetchActivities();
        return true;
      }

      // D1/Worker mode: update through API
      const resp = await fetch(`/api/admin/activities/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to update activity');

      await fetchActivities();
      return true;
    } catch (error: any) {
      console.error('Error updating activity:', error);
      throw error;
    }
  };

  const deleteActivity = async (id: string) => {
    try {
      if (restnestAdminEnabled()) {
        await deleteAdminRow('activities', id);
        await fetchActivities();
        return true;
      }

      // D1/Worker mode: delete through API
      const resp = await fetch(`/api/admin/activities/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to delete activity');

      await fetchActivities();
      return true;
    } catch (error: any) {
      console.error('Error deleting activity:', error);
      throw error;
    }
  };

  const completeActivity = async (id: string) => {
    return updateActivity(id, {
      is_completed: true,
      completed_at: new Date().toISOString(),
    });
  };

  useEffect(() => {
    fetchActivities();
  }, [entityType, entityId]);

  useAdminChanges(['activities'], fetchActivities);

  return {
    activities,
    loading,
    error,
    refetch: fetchActivities,
    createActivity,
    updateActivity,
    deleteActivity,
    completeActivity
  };
}

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses `isSupabaseMigrationComplete()` to transition from
 * Supabase direct queries to Worker API proxies.
 * 
 * Admin routes: /api/admin/activities, /api/admin/session
 * 
 * After full migration:
 *   - All supabase.from('activities') calls replaced with /api/admin/activities
 *   - Auth uses PBKDF2 D1 sessions (ADR-008)
 */
