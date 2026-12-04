import { useState, useEffect, useRef } from 'react';
import { supabase, type BlogPost, isSupabaseMigrationComplete } from '@/lib/supabase';
import {
  createAdminRow,
  deleteAdminRow,
  fetchAdminRows,
  restnestAdminEnabled,
  updateAdminRow,
} from '@/lib/restnest-admin';
import { useAdminChanges } from './useAdminChanges';

function cleanBlogValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined && value !== null)
  );
}

export function useBlogPosts() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const fetchBlogPosts = async () => {
    try {
      setLoading(true);
      setError(null);

      if (restnestAdminEnabled()) {
        // tags is a JSON column in D1; ask for it as a list so the row cards and
        // the tag editor can iterate it whatever the deployed bundle returns.
        const page = await fetchAdminRows<BlogPost>('blog_posts', { limit: 500, jsonFields: ['tags'] });
        setPosts(page.rows);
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

      // Fetch blog posts from the appropriate source
      let data: BlogPost[] = [];

      if (isSupabaseMigrationComplete()) {
        // Supabase mode: direct query
        const { data: supaData, error } = await supabase
          .from('blog_posts')
          .select('*')
          .order('publish_date', { ascending: false });

        if (error) throw error;
        data = supaData || [];
      } else {
        // D1/Worker mode: proxy through API
        const resp = await fetch('/api/admin/blog_posts', {
          credentials: 'include',
        });
        if (!resp.ok) throw new Error('Failed to fetch blog posts');
        data = await resp.json();
      }

      setPosts(data);
    } catch (err: any) {
      console.error('Error fetching blog posts:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch blog posts');
    } finally {
      setLoading(false);
    }
  };

  const createBlogPost = async (postData: Omit<BlogPost, 'id' | 'created_at' | 'publish_date'>) => {
    try {
      if (restnestAdminEnabled()) {
        const result = await createAdminRow<BlogPost>('blog_posts', cleanBlogValues(postData as Record<string, unknown>));
        await fetchBlogPosts();
        return result.row ?? result;
      }

      // D1/Worker mode: create through API
      const resp = await fetch('/api/admin/blog_posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(postData),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to create blog post');

      await fetchBlogPosts();
      return await resp.json();
    } catch (error: any) {
      console.error('Error creating blog post:', error);
      throw error;
    }
  };

  const updateBlogPost = async (id: string, updates: Partial<BlogPost>) => {
    try {
      if (restnestAdminEnabled()) {
        await updateAdminRow('blog_posts', id, cleanBlogValues(updates as Record<string, unknown>));
        await fetchBlogPosts();
        return true;
      }

      // D1/Worker mode: update through API
      const resp = await fetch(`/api/admin/blog_posts/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to update blog post');

      await fetchBlogPosts();
      return true;
    } catch (error: any) {
      console.error('Error updating blog post:', error);
      throw error;
    }
  };

  const deleteBlogPost = async (id: string) => {
    try {
      if (restnestAdminEnabled()) {
        await deleteAdminRow('blog_posts', id);
        await fetchBlogPosts();
        return true;
      }

      // D1/Worker mode: delete through API
      const resp = await fetch(`/api/admin/blog_posts/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!resp.ok) throw new Error('Failed to delete blog post');

      await fetchBlogPosts();
      return true;
    } catch (error: any) {
      console.error('Error deleting blog post:', error);
      throw error;
    }
  };

  useEffect(() => {
    fetchBlogPosts();
  }, []);

  useAdminChanges(['blog_posts'], fetchBlogPosts);

  return {
    posts,
    blogPosts: posts,
    loading,
    error,
    refetch: fetchBlogPosts,
    createBlogPost,
    updateBlogPost,
    deleteBlogPost
  };
}

// ---- Migration helper ---------------------------------------------------

/**
 * MIGRATION NOTES:
 * ----------------
 * This hook uses `isSupabaseMigrationComplete()` to transition from
 * Supabase direct queries to Worker API proxies.
 * 
 * Admin routes: /api/admin/blog_posts, /api/admin/session
 * 
 * After full migration:
 *   - All supabase.from('blog_posts') calls replaced with /api/admin/blog_posts
 *   - Auth uses PBKDF2 D1 sessions (ADR-008)
 */
