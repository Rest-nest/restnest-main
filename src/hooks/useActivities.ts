import { useState, useEffect } from 'react';
import { supabase, type Activity } from '../lib/supabase';

export function useActivities(entityType?: string, entityId?: string) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchActivities = async () => {
    try {
      setLoading(true);
      setError(null);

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
      const { data, error } = await supabase
        .from('activities')
        .insert([{
          ...activityData,
          activity_date: activityData.activity_date || new Date().toISOString()
        }])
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

    // Real-time subscription
    const channelName = entityType && entityId
      ? `activities_${entityType}_${entityId}`
      : 'activities_all';

    const subscription = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activities' }, () => {
        fetchActivities();
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [entityType, entityId]);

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
