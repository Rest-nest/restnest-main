import { useState, useEffect } from 'react';
import { supabase, type Activity } from '../lib/supabase';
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

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setError('Authentication required');
        return;
      }

      let query = supabase
        .from('activities')
        .select('*')
        .order('created_at', { ascending: false });

      // Filter by entity if provided
      if (entityType && entityId) {
        query = query.eq('entity_type', entityType).eq('entity_id', entityId);
      } else if (entityType) {
        query = query.eq('entity_type', entityType);
      }

      const { data, error } = await query;

      if (error) throw error;

      setActivities(data || []);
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

      const { data, error } = await supabase
        .from('activities')
        .insert([payload])
        .select()
        .single();

      if (error) throw error;

      await fetchActivities();
      return data;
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

      const { error } = await supabase
        .from('activities')
        .update(updates)
        .eq('id', id);

      if (error) throw error;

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

      const { error } = await supabase
        .from('activities')
        .delete()
        .eq('id', id);

      if (error) throw error;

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
      completed_at: new Date().toISOString()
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
