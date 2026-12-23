import { useState, useEffect } from 'react';
import { supabase, Inquiry } from '@/lib/supabase';
import { fetchAdminRowsAll, restnestAdminEnabled } from '@/lib/restnest-admin';

/**
 * Worker mode reads the same rows the Supabase query returned.
 *
 * `/admin/rows` has no joins, so Supabase's `properties (title)` is rebuilt from a
 * second read: InquiriesManager searches by that title and prints it in the table,
 * the detail drawer and the export, so a port that skipped it would silently
 * regress the screen.
 */
async function fetchInquiriesFromWorker(): Promise<Inquiry[]> {
  const [inquiryRows, propertyRows] = await Promise.all([
    fetchAdminRowsAll<Inquiry>('inquiries', { order: 'created_at', direction: 'desc' }),
    fetchAdminRowsAll<{ id?: string; title?: string }>('properties'),
  ]);
  const titles = new Map(propertyRows.map((row) => [String(row.id), row.title ?? '']));
  return inquiryRows.map((inquiry) => {
    const title = inquiry.property_id ? titles.get(String(inquiry.property_id)) : undefined;
    return title === undefined ? inquiry : { ...inquiry, properties: { title } };
  });
}

export function useInquiries() {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInquiries = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setInquiries(await fetchInquiriesFromWorker());
        return;
      }

      // The staging bundle is built without VITE_SUPABASE_*, which makes this
      // client null; calling .from() on it is the "Cannot read properties of null"
      // that used to land in error state with no explanation.
      if (!supabase) {
        setError('No data backend is configured');
        return;
      }

      const { data, error: queryError } = await supabase
        .from('inquiries')
        .select(`
          *,
          properties (
            title
          )
        `)
        .order('created_at', { ascending: false });

      if (queryError) throw queryError;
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

  return { inquiries, loading, error, refetch: fetchInquiries };
}
