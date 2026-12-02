import { useCallback, useEffect, useState } from 'react';
import { automationFetch } from '@/lib/automation-api';

export interface ContentTopic {
  id: string;
  title: string;
  target_keyword: string | null;
  status: string;
  planned_date: string | null;
  created_at: string;
  opportunity_score: number | null;
}

export interface ContentArticle {
  id: string;
  title: string;
  slug: string;
  status: string;
  source_type: string;
  language: string;
  approved_by: string | null;
  approved_at: string | null;
  published_at: string | null;
  blog_post_id: string | null;
  updated_at: string;
  content_generation_jobs: Array<{ provider: string; model: string | null; status: string }> | null;
  content_topics: Array<{ title: string; target_keyword: string | null }> | null;
  content_reviews: Array<{ status: string; reviewed_at: string }> | null;
}

export interface ContentSettings {
  id: string;
  weekly_target: number;
  approval_required: boolean;
  preferred_categories: string[];
  target_destinations: string[];
  preferred_word_count: number;
  generation_enabled: boolean;
  cost_limit: number;
  default_language: string;
  brand_voice: string | null;
  approved_source_domains: string[];
  image_license: string | null;
}

export interface ArticleDetail extends ContentArticle {
  excerpt: string;
  body: string;
  meta_title: string | null;
  meta_description: string | null;
  target_keyword: string | null;
  supporting_keywords: string[];
}

export function useContentAutomation() {
  const [topics, setTopics] = useState<ContentTopic[]>([]);
  const [articles, setArticles] = useState<ContentArticle[]>([]);
  const [settings, setSettings] = useState<ContentSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [topicResult, articleResult, settingsResult] = await Promise.all([
        automationFetch<{ topics: ContentTopic[] }>('/api/admin/content/topics'),
        automationFetch<{ articles: ContentArticle[] }>('/api/admin/content/articles'),
        automationFetch<{ settings: ContentSettings | null }>('/api/admin/content/settings'),
      ]);
      setTopics(topicResult.topics || []);
      setArticles(articleResult.articles || []);
      setSettings(settingsResult.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load content automation data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(async <T,>(key: string, path: string, init?: RequestInit): Promise<T> => {
    setBusy(key);
    setError(null);
    try {
      const result = await automationFetch<T>(path, init);
      await load();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Automation request failed';
      setError(message);
      throw new Error(message);
    } finally {
      setBusy(null);
    }
  }, [load]);

  const createTopic = useCallback((input: {
    title: string;
    description?: string;
    targetKeyword?: string;
    supportingKeywords?: string[];
    searchIntent?: string;
    sources?: Array<{ title?: string; url?: string; publisher?: string; claimSummary?: string }>;
  }) => run<{ topicId: string; warnings: string[] }>('create-topic', '/api/admin/content/topics', {
    method: 'POST',
    body: JSON.stringify(input),
  }), [run]);

  const generate = useCallback((topicId: string) => run<{ articleId: string; warnings: string[] }>(
    'generate-' + topicId,
    '/api/admin/content/generate',
    { method: 'POST', body: JSON.stringify({ topicId }) }
  ), [run]);

  const generateWeekly = useCallback(() => run<{ generated: number; skipped?: string }>(
    'generate-weekly',
    '/api/admin/content/generate-weekly',
    { method: 'POST', body: '{}' }
  ), [run]);

  const transition = useCallback((articleId: string, action: string, extra: Record<string, unknown> = {}) =>
    run<{ ok: boolean; status: string }>(
      `${action}-${articleId}`,
      `/api/admin/content/articles/${encodeURIComponent(articleId)}/transition`,
      { method: 'POST', body: JSON.stringify({ action, ...extra }) }
    ), [run]);

  const updateSettings = useCallback((updates: Partial<ContentSettings>) =>
    run<{ settings: ContentSettings }>('settings', '/api/admin/content/settings', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }), [run]);

  const loadArticle = useCallback((articleId: string) =>
    automationFetch<{ article: ArticleDetail }>(
      `/api/admin/content/articles/${encodeURIComponent(articleId)}`
    ), []);

  return {
    topics,
    articles,
    settings,
    loading,
    error,
    busy,
    createTopic,
    generate,
    generateWeekly,
    transition,
    updateSettings,
    loadArticle,
    refetch: load,
  };
}
