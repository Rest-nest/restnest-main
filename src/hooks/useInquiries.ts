import { useState, useEffect } from 'react';
import { supabase, Inquiry } from '@/lib/supabase';
import { fetchAdminProperties, fetchAdminRows, restnestAdminEnabled } from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

export function useInquiries() {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInquiries = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        const [rows, properties] = await Promise.all([
          fetchAdminRows<Record<string, any>>('inquiries', { limit: 500 }),
          fetchAdminProperties(),
        ]);
        const titles = new Map(properties.map((property) => [property.id, property.title]));
        setInquiries(rows.rows.map((row) => ({
          ...row,
          properties: row.property_id && titles.has(row.property_id)
            ? { title: titles.get(row.property_id) }
            : null,
        })) as Inquiry[]);
        return;
      }

      const { data, error } = await supabase
        .from('inquiries')
        .select(`
          *,
          properties (
            title
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setInquiries(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch inquiries');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInquiries();
  }, []);

  useAdminChanges(['inquiries'], fetchInquiries);

  return { inquiries, loading, error, refetch: fetchInquiries };
}
