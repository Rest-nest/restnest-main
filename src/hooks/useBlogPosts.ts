import { useState, useEffect } from 'react';
import { supabase, BlogPost } from '@/lib/supabase';

export function useBlogPosts() {
  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBlogPosts = async () => {
    try {
      setLoading(true);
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

    // Set up real-time subscription
    const subscription = supabase
      .channel('blog_posts_changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'blog_posts' },
        () => {
          fetchBlogPosts();
        }
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  async function deleteBlogPost(id: string) {
    const { error } = await supabase.from('blog_posts').delete().eq('id', id);
    if (error) throw error;
    await fetchBlogPosts();
  }

  return { blogPosts, loading, error, refetch: fetchBlogPosts, deleteBlogPost };
}