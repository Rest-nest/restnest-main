import { contentEnabled, contentFetch as serviceFetch } from '@/lib/content-service';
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
  auto_approved?: boolean;
  approved_by: string | null;
  approved_at: string | null;
  published_at: string | null;
  blog_post_id: string | null;
  updated_at: string;
  content_generation_jobs: Array<{ provider: string; model: string | null; status: string }> | null;
  /**
   * A topic is a to-one relation, so the Worker hands back the joined row rather
   * than a one-element array. Nothing rendered this yet; the shape is stated here
   * so the first screen that uses it does not have to guess.
   */
  content_topics: { title: string; target_keyword: string | null } | null;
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

/**
 * A generation job is the queue entry the HudsAI runner picks up. It exists
 * before any article does, which is why the panel needs it: without it, a
 * clicked "Generate draft" looks like nothing happened until the runner returns.
 */
export interface ContentJob {
  id: string;
  topic_id: string | null;
  article_id: string | null;
  status: 'queued' | 'running' | 'success' | 'failed';
  provider: string;
  model: string | null;
  prompt_version: string;
  attempt_count: number;
  last_error: string | null;
  claimed_at: string | null;
  created_at: string;
  topic_title: string | null;
}

/**
 * Two transports behind one surface.
 *
 * Worker mode is the staging topology: the Worker's own /admin/content/* routes
 * read and write D1, and the browser's first-party restnest_session cookie is the
 * credential (serviceFetch sends it with credentials: 'include').
 *
 * The legacy branch stays so an admin-server build pointed at Supabase still
 * compiles and runs; it needs the /api/admin/content/* prefix and a Bearer token
 * from the automation bootstrap. Nothing in this hook pretends both are live --
 * the error text a failed request surfaces comes from whichever transport ran.
 */
const workerMode = contentEnabled();
const WORKER_PREFIX = '/admin/content';
const LEGACY_PREFIX = '/api/admin/content';

function contentFetch<T>(route: string, init?: RequestInit): Promise<T> {
  if (workerMode) return serviceFetch<T>(`${WORKER_PREFIX}${route}`, init);
  return automationFetch<T>(`${LEGACY_PREFIX}${route}`, init);
}

export function useContentAutomation() {
  const [topics, setTopics] = useState<ContentTopic[]>([]);
  const [articles, setArticles] = useState<ContentArticle[]>([]);
  const [jobs, setJobs] = useState<ContentJob[]>([]);
  const [jobCounts, setJobCounts] = useState<Record<string, number>>({});
  const [settings, setSettings] = useState<ContentSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      // The jobs read is Worker-only and supplementary: an older bundle that has
      // no /admin/content/jobs route must not blank the whole screen, so its
      // failure degrades to an empty queue instead of joining the rejected Promise.
      const [topicResult, articleResult, settingsResult, jobResult] = await Promise.all([
        contentFetch<{ topics: ContentTopic[] }>('/topics'),
        contentFetch<{ articles: ContentArticle[] }>('/articles'),
        contentFetch<{ settings: ContentSettings | null }>('/settings'),
        workerMode
          ? contentFetch<{ jobs: ContentJob[]; counts: Record<string, number> }>('/jobs?limit=50')
            .catch(() => ({ jobs: [] as ContentJob[], counts: {} as Record<string, number> }))
          : Promise.resolve({ jobs: [] as ContentJob[], counts: {} as Record<string, number> }),
      ]);
      setTopics(topicResult.topics || []);
      setArticles(articleResult.articles || []);
      setSettings(settingsResult.settings);
      setJobs(jobResult.jobs || []);
      setJobCounts(jobResult.counts || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load content automation data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(async <T,>(key: string, route: string, init?: RequestInit): Promise<T> => {
    setBusy(key);
    setError(null);
    try {
      const result = await contentFetch<T>(route, init);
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
  }) => run<{ topicId: string; warnings: string[] }>('create-topic', '/topics', {
    method: 'POST',
    body: JSON.stringify(input),
  }), [run]);

  /**
   * Worker mode queues the job: the article only exists once the HudsAI runner on
   * the VPS posts a draft back, so articleId stays null and the refreshed queue
   * row is what the panel shows.
   */
  const generate = useCallback((topicId: string) => run<{
    articleId: string | null;
    jobId?: string;
    reused?: boolean;
    warnings: string[];
  }>('generate-' + topicId, '/generate', { method: 'POST', body: JSON.stringify({ topicId }) }), [run]);

  const generateWeekly = useCallback(() => run<{ generated: number; skipped?: string }>(
    'generate-weekly',
    '/generate-weekly',
    { method: 'POST', body: '{}' }
  ), [run]);

  const transition = useCallback((articleId: string, action: string, extra: Record<string, unknown> = {}) =>
    run<{ ok: boolean; status: string }>(
      `${action}-${articleId}`,
      `/articles/${encodeURIComponent(articleId)}/transition`,
      { method: 'POST', body: JSON.stringify({ action, ...extra }) }
    ), [run]);

  const updateSettings = useCallback((updates: Partial<ContentSettings>) =>
    run<{ settings: ContentSettings }>('settings', '/settings', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }), [run]);

  const loadArticle = useCallback((articleId: string) =>
    contentFetch<{ article: ArticleDetail }>(`/articles/${encodeURIComponent(articleId)}`), []);

  return {
    topics,
    articles,
    jobs,
    jobCounts,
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
