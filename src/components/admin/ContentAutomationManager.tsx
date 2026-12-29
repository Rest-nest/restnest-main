import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AlertCircle, CheckCircle2, Clock, FileText, Loader2, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import {
  useContentAutomation,
  type ArticleDetail,
  type ContentArticle,
  type ContentSettings,
} from '@/hooks/useContentAutomation';
import { contentEnabled, contentIdentity } from '@/lib/content-service';
import type { WorkerSessionUser } from '@/lib/restnest-admin';

type Tab = 'queue' | 'topics' | 'settings';

type GateState = 'checking' | 'denied' | 'forbidden' | 'unreachable' | 'ready';

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (status === 'APPROVED' || status === 'PUBLISHED') return 'default';
  if (status === 'REJECTED' || status === 'FAILED_VALIDATION') return 'destructive';
  if (status === 'READY_FOR_REVIEW') return 'outline';
  return 'secondary';
}

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/**
 * The production admin SPA signs in with Supabase, and the Content Studio
 * endpoints live on the content Worker (content.restnest.ca). This gate
 * derives the Worker session from the Supabase session: it sends the Supabase
 * access token to /auth/bridge, the Worker verifies it server-side and mints
 * the panel session cookie. No second password - the admin login is the
 * authorization (D-023).
 */
export function ContentAutomationManager() {
  if (!contentEnabled()) return <ContentStudio user={null} />;
  return <ContentGate />;
}

function ContentGate() {
  const [gate, setGate] = useState<GateState>('checking');
  const [panelUser, setPanelUser] = useState<WorkerSessionUser | null>(null);
  const [reachError, setReachError] = useState<string | null>(null);

  const check = useCallback(async () => {
    setGate('checking');
    setReachError(null);
    try {
      const { user } = await contentIdentity();
      if (user?.is_admin) {
        setPanelUser(user);
        setGate('ready');
      } else if (user) {
        // Signed in, but this Worker account may not use the panel.
        setGate('forbidden');
      } else {
        setGate('denied');
      }
    } catch (error) {
      setReachError(error instanceof Error ? error.message : 'Could not reach the content service');
      setGate('unreachable');
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);


  if (gate === 'checking') {
    return (
      <div className="flex items-center justify-center py-16 text-gray-500">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Checking the content service session…
      </div>
    );
  }

  if (gate === 'unreachable') {
    return (
      <div className="space-y-6">
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-red-800">Could not reach the content automation service</p>
              <p className="text-sm text-red-700">{reachError}</p>
              <p className="text-xs text-red-600">
                Check the content service connection and retry.
              </p>
            </div>
          </CardContent>
        </Card>
        <Button variant="outline" size="sm" onClick={() => void check()}>
          <RefreshCw className="h-4 w-4 mr-2" /> Retry
        </Button>
      </div>
    );
  }

  if (gate === 'denied') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Content Studio</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-gray-600">
            Your admin account is not authorized for the Content Studio. Panel access is limited to
            super admins — ask the owner to set the panel claim on this account.
          </p>
          <Button variant="outline" size="sm" onClick={() => void check()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (gate === 'forbidden') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Content Studio</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-gray-600">
            This content-service account does not have admin access. Sign in with the panel admin account.
          </p>
          <Button variant="outline" size="sm" onClick={() => void check()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return <ContentStudio user={panelUser} />;
}

function ContentStudio({ user }: { user: WorkerSessionUser | null }) {
  const automation = useContentAutomation();
  const [tab, setTab] = useState<Tab>('queue');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArticleDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [comment, setComment] = useState('');
  const [revisedTitle, setRevisedTitle] = useState('');
  const [revisedBody, setRevisedBody] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [topicTitle, setTopicTitle] = useState('');
  const [topicDescription, setTopicDescription] = useState('');
  const [topicKeyword, setTopicKeyword] = useState('');
  const [sourceUrls, setSourceUrls] = useState('');
  const [settingsDraft, setSettingsDraft] = useState<Partial<ContentSettings> | null>(null);

  const openArticle = async (article: ContentArticle) => {
    setSelectedId(article.id);
    setDetailLoading(true);
    setComment('');
    setRevisedTitle('');
    setRevisedBody('');
    setScheduledAt('');
    try {
      const result = await automation.loadArticle(article.id);
      setDetail(result.article);
      setRevisedTitle(result.article.title);
      setRevisedBody(result.article.body);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const act = async (action: string, extra: Record<string, unknown> = {}, confirmMessage?: string) => {
    if (!detail) return;
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    try {
      await automation.transition(detail.id, action, extra);
      const refreshed = await automation.loadArticle(detail.id);
      setDetail(refreshed.article);
      setComment('');
    } catch {
      // Error is surfaced by the hook banner.
    }
  };

  const addTopic = async () => {
    if (!topicTitle.trim()) return;
    const sources = sourceUrls
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((url) => ({ url }));
    try {
      await automation.createTopic({
        title: topicTitle.trim(),
        description: topicDescription.trim(),
        targetKeyword: topicKeyword.trim() || undefined,
        sources,
      });
      setTopicTitle('');
      setTopicDescription('');
      setTopicKeyword('');
      setSourceUrls('');
    } catch {
      // Error is surfaced by the hook banner.
    }
  };

  const saveSettings = async () => {
    if (!settingsDraft) return;
    try {
      await automation.updateSettings(settingsDraft);
      setSettingsDraft(null);
    } catch {
      // Error is surfaced by the hook banner.
    }
  };

  const draftSettings = (): Partial<ContentSettings> => ({
    weekly_target: settingsDraft?.weekly_target ?? automation.settings?.weekly_target ?? 5,
    generation_enabled: settingsDraft?.generation_enabled ?? automation.settings?.generation_enabled ?? false,
    default_language: settingsDraft?.default_language ?? automation.settings?.default_language ?? 'en',
    brand_voice: settingsDraft?.brand_voice ?? automation.settings?.brand_voice ?? '',
    approved_source_domains: settingsDraft?.approved_source_domains ?? asList(automation.settings?.approved_source_domains),
    image_license: settingsDraft?.image_license ?? automation.settings?.image_license ?? '',
    preferred_categories: settingsDraft?.preferred_categories ?? asList(automation.settings?.preferred_categories),
  });

  // The queue is the only place a job is visible, and jobs are the gap between an
  // admin pressing "Generate draft" and the runner writing the draft back.
  const pendingJobs = automation.jobs.filter((job) => job.status === 'queued' || job.status === 'running');
  const lastFailedJob = automation.jobs.find((job) => job.status === 'failed');

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Content Studio</h1>
          <p className="text-sm text-gray-600 mt-1">AI-assisted drafts with mandatory human approval (ADR-004)</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void automation.refetch()} disabled={automation.busy !== null}>
          <RefreshCw className={`h-4 w-4 mr-2 ${automation.loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {user && <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-2">
        <span className="text-sm text-gray-600">
          Content service session (derived from your admin sign-in):{' '}
          <span className="font-medium text-gray-900">{user?.email ?? user?.id ?? 'panel admin'}</span>
        </span>
      </div>}

      <Card className="bg-amber-50 border-amber-200">
        <CardContent className="pt-6 flex gap-3">
          <ShieldCheck className="h-6 w-6 text-amber-700 shrink-0" />
          <div>
            <h3 className="font-semibold text-amber-900">No automatic approval or publication</h3>
            <p className="text-sm text-amber-800 mt-1">
              Automations can prepare drafts and hand them to review. Only a signed-in human can approve a
              draft, and publication is recorded against that reviewer&rsquo;s user id. Generation is disabled
              by default and every draft is clearly labelled until a person approves it.
            </p>
          </div>
        </CardContent>
      </Card>

      {automation.error && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <p className="text-sm text-red-700">{automation.error}</p>
          </CardContent>
        </Card>
      )}

      <div className="flex gap-2 border-b">
        {([
          ['queue', 'Review queue', FileText],
          ['topics', 'Topics & drafts', Sparkles],
          ['settings', 'Settings', ShieldCheck],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-4 py-2 text-sm font-medium flex items-center gap-2 ${
              tab === id ? 'text-primary-color border-b-2 border-primary-color' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {automation.loading && (
        <div className="flex items-center justify-center py-10 text-gray-500">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading content automation…
        </div>
      )}

      {tab === 'queue' && pendingJobs.length > 0 && (
        <Card className="border-sky-200 bg-sky-50">
          <CardContent className="pt-6 flex gap-3">
            <Clock className="h-5 w-5 text-sky-700 shrink-0 mt-0.5" />
            <div className="text-sm text-sky-900 space-y-1">
              <p className="font-semibold">
                {pendingJobs.length} generation job{pendingJobs.length === 1 ? '' : 's'} waiting on the HudsAI runner
              </p>
              <p className="text-xs text-sky-800">
                Nothing is written until the runner returns a draft. An unclaimed claim goes back to the queue after
                15 minutes, and a job is abandoned after three attempts.
              </p>
              {lastFailedJob?.last_error && (
                <p className="text-xs text-red-700">
                  Last failure ({lastFailedJob.topic_title || lastFailedJob.id}): {lastFailedJob.last_error}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'queue' && !automation.loading && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-3">
            <h2 className="font-semibold text-gray-800">Articles ({automation.articles.length})</h2>
            {automation.articles.length === 0 && (
              <p className="text-sm text-gray-500">No drafts yet. Add a topic and generate a draft.</p>
            )}
            {automation.articles.map((article) => (
              <Card
                key={article.id}
                className={`cursor-pointer ${selectedId === article.id ? 'ring-2 ring-primary-color' : ''}`}
                onClick={() => void openArticle(article)}
              >
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-sm leading-snug">{article.title}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {article.auto_approved && (
                        <Badge variant="outline" className="border-sky-300 bg-sky-50 text-sky-700">Auto-approved</Badge>
                      )}
                      <Badge variant={statusVariant(article.status)}>{article.status.replace(/_/g, ' ')}</Badge>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">
                    {article.source_type} · {article.language} · {new Date(article.updated_at).toLocaleDateString()}
                  </p>
                  {article.auto_approved && (
                    <p className="text-xs text-sky-700 flex items-center gap-1">
                      <ShieldCheck className="h-3 w-3" /> Approved by the brand gate {new Date(article.approved_at || '').toLocaleDateString()}
                    </p>
                  )}
                  {article.approved_by && !article.auto_approved && (
                    <p className="text-xs text-green-700 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Human approved {new Date(article.approved_at || '').toLocaleDateString()}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="lg:col-span-2">
            {!detail && !detailLoading && (
              <Card>
                <CardContent className="py-12 text-center text-sm text-gray-500">
                  Select an article to review its draft and editorial controls.
                </CardContent>
              </Card>
            )}
            {detailLoading && (
              <Card>
                <CardContent className="py-12 flex items-center justify-center text-gray-500">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading draft…
                </CardContent>
              </Card>
            )}
            {detail && !detailLoading && (
              <Card>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle>{detail.title}</CardTitle>
                      <p className="text-xs text-gray-500 mt-1">
                        /blog/{detail.slug} · status {detail.status.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {detail.auto_approved && (
                        <Badge variant="outline" className="border-sky-300 bg-sky-50 text-sky-700">Auto-approved</Badge>
                      )}
                      <Badge variant={statusVariant(detail.status)}>{detail.status.replace(/_/g, ' ')}</Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {detail.content_generation_jobs?.[0] && (
                    <p className="text-xs text-gray-500">
                      Generated by {detail.content_generation_jobs[0].provider}
                      {detail.content_generation_jobs[0].model ? ` · ${detail.content_generation_jobs[0].model}` : ''}
                    </p>
                  )}
                  <div>
                    <label className="block text-sm font-medium mb-1">Title</label>
                    <Input value={revisedTitle} onChange={(e) => setRevisedTitle(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Body</label>
                    <Textarea rows={14} value={revisedBody} onChange={(e) => setRevisedBody(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Review comment</label>
                    <Textarea
                      rows={2}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Required context for revision requests or rejections"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2">
                    {detail.status === 'DRAFT' && (
                      <Button
                        onClick={() => void act('submit', {}, 'Send this draft for editorial review?')}
                        disabled={automation.busy !== null}
                      >
                        Submit for review
                      </Button>
                    )}
                    {(detail.status === 'READY_FOR_REVIEW' || detail.status === 'REVISION_REQUESTED') && (
                      <>
                        <Button
                          onClick={() => void act('approve', { comments: comment }, 'Approve this draft? Your user id will be recorded as the approver.')}
                          disabled={automation.busy !== null}
                        >
                          <CheckCircle2 className="h-4 w-4 mr-2" /> Approve
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => void act('request_revision', { comments: comment })}
                          disabled={automation.busy !== null || !comment.trim()}
                        >
                          Request revision
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => void act('reject', { comments: comment }, 'Reject this draft?')}
                          disabled={automation.busy !== null || !comment.trim()}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {(detail.status === 'REVISION_REQUESTED' || detail.status === 'FAILED_VALIDATION') && (
                      <Button
                        variant="outline"
                        onClick={() => void act('revise', { title: revisedTitle, body: revisedBody, comments: comment })}
                        disabled={automation.busy !== null}
                      >
                        Save revision
                      </Button>
                    )}
                    {detail.status === 'APPROVED' && (
                      <>
                        <div className="flex items-center gap-2">
                          <Input
                            type="datetime-local"
                            value={scheduledAt}
                            onChange={(e) => setScheduledAt(e.target.value)}
                            className="w-60"
                          />
                          <Button
                            variant="outline"
                            onClick={() => void act('schedule', { scheduledAt: scheduledAt || undefined })}
                            disabled={automation.busy !== null}
                          >
                            <Clock className="h-4 w-4 mr-2" /> Schedule
                          </Button>
                        </div>
                        <Button
                          onClick={() => void act('publish', {}, 'Publish this article to the blog now?')}
                          disabled={automation.busy !== null || !detail.blog_post_id}
                        >
                          Publish now
                        </Button>
                      </>
                    )}
                    {detail.status === 'SCHEDULED' && (
                      <Button
                        onClick={() => void act('publish', {}, 'Publish this scheduled article now?')}
                        disabled={automation.busy !== null}
                      >
                        Publish now
                      </Button>
                    )}
                  </div>

                  {!detail.approved_by && (
                    <p className="text-xs text-amber-700 flex items-center gap-1">
                      <AlertCircle className="h-3 w-3" /> Not approved by a human. Publication is blocked.
                    </p>
                  )}
                  {detail.auto_approved && (
                    <p className="text-xs text-sky-700 flex items-center gap-1">
                      <ShieldCheck className="h-3 w-3" /> Auto-approved by the brand gate on {new Date(detail.approved_at || '').toLocaleDateString()}; the runner publishes it on its pacing schedule.
                    </p>
                  )}
                  {detail.blog_post_id && detail.published_at && (
                    <p className="text-xs text-green-700">
                      Published {new Date(detail.published_at).toLocaleString()}; the public blog refreshes on its normal ISR cycle when on-demand revalidation is not configured.
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === 'topics' && !automation.loading && (
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Add a topic</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Title</label>
                  <Input value={topicTitle} onChange={(e) => setTopicTitle(e.target.value)} placeholder="Where to stay in Tulum" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Target keyword</label>
                  <Input value={topicKeyword} onChange={(e) => setTopicKeyword(e.target.value)} placeholder="tulum vacation rentals" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Brief</label>
                <Textarea rows={3} value={topicDescription} onChange={(e) => setTopicDescription(e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Approved research URLs (one per line)</label>
                <Textarea rows={3} value={sourceUrls} onChange={(e) => setSourceUrls(e.target.value)} placeholder="https://example.com/guide" />
                <p className="text-xs text-gray-500 mt-1">
                  Only domains listed in Settings are treated as verified. Others are held for human review.
                </p>
              </div>
              <Button onClick={() => void addTopic()} disabled={automation.busy !== null || !topicTitle.trim()}>
                Add topic
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Topics ({automation.topics.length})</CardTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void automation.generateWeekly().catch(() => undefined)}
                disabled={automation.busy !== null}
              >
                Generate weekly drafts
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {automation.topics.length === 0 && <p className="text-sm text-gray-500">No topics yet.</p>}
              {automation.topics.map((topic) => (
                <div key={topic.id} className="flex items-center justify-between border rounded-lg p-3 gap-4">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{topic.title}</p>
                    <p className="text-xs text-gray-500">
                      {topic.target_keyword || 'no keyword'} · {topic.status}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void automation.generate(topic.id).catch(() => undefined)}
                    disabled={automation.busy !== null}
                  >
                    {automation.busy === 'generate-' + topic.id ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Generate draft'}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'settings' && !automation.loading && (
        <Card>
          <CardHeader><CardTitle>Automation settings</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Weekly draft target</label>
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={draftSettings().weekly_target ?? 5}
                  onChange={(e) => setSettingsDraft({ ...draftSettings(), weekly_target: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Default language</label>
                <Input
                  value={draftSettings().default_language ?? 'en'}
                  onChange={(e) => setSettingsDraft({ ...draftSettings(), default_language: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Brand voice</label>
              <Textarea
                rows={3}
                value={draftSettings().brand_voice ?? ''}
                onChange={(e) => setSettingsDraft({ ...draftSettings(), brand_voice: e.target.value })}
                placeholder="Warm, precise, locally informed; no unverified claims."
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Approved source domains (one per line)</label>
              <Textarea
                rows={3}
                value={(draftSettings().approved_source_domains ?? []).join('\n')}
                onChange={(e) => setSettingsDraft({
                  ...draftSettings(),
                  approved_source_domains: e.target.value.split('\n').map((v) => v.trim()).filter(Boolean),
                })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Image licence policy</label>
              <Input
                value={draftSettings().image_license ?? ''}
                onChange={(e) => setSettingsDraft({ ...draftSettings(), image_license: e.target.value })}
                placeholder="Unverified — do not publish without review."
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draftSettings().generation_enabled ?? false}
                onChange={(e) => setSettingsDraft({ ...draftSettings(), generation_enabled: e.target.checked })}
              />
              Enable scheduled draft generation
            </label>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
              <span className="text-sm font-medium">Human approval required</span>
              <Badge variant="default">Always on — ADR-004</Badge>
            </div>
            <Button onClick={() => void saveSettings()} disabled={automation.busy !== null || !settingsDraft}>
              Save settings
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
