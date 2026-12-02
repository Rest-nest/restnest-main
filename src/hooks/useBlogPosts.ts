import { useState, useEffect } from 'react';
import { supabase, BlogPost } from '@/lib/supabase';
import { fetchAdminBlogPosts, restnestAdminEnabled } from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

export function useBlogPosts() {
  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBlogPosts = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        setBlogPosts((await fetchAdminBlogPosts()) as BlogPost[]);
        return;
      }

      const { data, error } = await supabase
        .from('blog_posts')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setBlogPosts(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch blog posts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBlogPosts();
  }, []);

  useAdminChanges(['blog_posts'], fetchBlogPosts);

  return { blogPosts, loading, error, refetch: fetchBlogPosts };
}
