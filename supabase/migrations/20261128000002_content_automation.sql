-- Content automation engine.
-- ADR-004: automation never approves or publishes a draft. Every approval and
-- publication is attributed to an authenticated human reviewer.

create table if not exists public.content_topics (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  target_keyword text,
  supporting_keywords text[] not null default '{}',
  search_intent text,
  destination text,
  related_property_ids uuid[] not null default '{}',
  opportunity_score numeric,
  status text not null default 'IDEA',
  planned_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.content_generation_jobs (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid references public.content_topics(id) on delete set null,
  article_id uuid,
  status text not null default 'queued' check (status in ('queued', 'running', 'success', 'failed')),
  provider text not null default 'mock',
  model text,
  prompt_version text not null default '2026-11-28',
  attempt_count integer not null default 0,
  token_usage integer not null default 0,
  estimated_cost numeric not null default 0,
  idempotency_key text,
  last_error text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (idempotency_key)
);

create table if not exists public.content_articles (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid references public.content_topics(id) on delete set null,
  title text not null,
  slug text not null unique,
  excerpt text not null default '',
  body text not null default '',
  category text,
  target_keyword text,
  supporting_keywords text[] not null default '{}',
  meta_title text,
  meta_description text,
  canonical_url text,
  featured_image_url text,
  status text not null default 'IDEA',
  source_type text not null default 'automation' check (source_type in ('automation', 'human')),
  generated_by_job_id uuid references public.content_generation_jobs(id) on delete set null,
  language text not null default 'en',
  brand_voice text,
  image_license text,
  approved_by uuid,
  approved_at timestamptz,
  published_at timestamptz,
  blog_post_id uuid,
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_content_articles_status on public.content_articles (status, updated_at desc);
create index if not exists idx_content_articles_topic on public.content_articles (topic_id);

alter table public.content_generation_jobs
  add constraint content_generation_jobs_article_fk
  foreign key (article_id) references public.content_articles(id) on delete set null;

alter table public.content_articles
  add constraint content_articles_blog_post_fk
  foreign key (blog_post_id) references public.blog_posts(id) on delete set null;

create table if not exists public.content_article_revisions (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.content_articles(id) on delete cascade,
  revision_number integer not null,
  title text not null,
  body text not null,
  seo_metadata jsonb not null default '{}'::jsonb,
  editor_id uuid,
  change_summary text,
  created_at timestamptz not null default now(),
  unique (article_id, revision_number)
);

create table if not exists public.content_research_sources (
  id uuid primary key default gen_random_uuid(),
  article_id uuid references public.content_articles(id) on delete cascade,
  topic_id uuid references public.content_topics(id) on delete cascade,
  source_title text not null,
  source_url text not null,
  publisher text,
  retrieved_at timestamptz not null default now(),
  claim_summary text,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.content_article_links (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.content_articles(id) on delete cascade,
  linked_article_id uuid not null references public.content_articles(id) on delete cascade,
  link_type text not null default 'related',
  unique (article_id, linked_article_id, link_type)
);

create table if not exists public.content_reviews (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.content_articles(id) on delete cascade,
  reviewer_id uuid,
  status text not null check (status in ('approved', 'revision_requested', 'rejected')),
  comments text,
  quality_report jsonb not null default '{}'::jsonb,
  reviewed_at timestamptz not null default now()
);

create index if not exists idx_content_reviews_article on public.content_reviews (article_id, reviewed_at desc);

create table if not exists public.content_publication_jobs (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.content_articles(id) on delete cascade,
  scheduled_at timestamptz,
  status text not null default 'queued' check (status in ('queued', 'running', 'success', 'failed')),
  attempts integer not null default 0,
  published_at timestamptz,
  last_error text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  unique (idempotency_key)
);

create table if not exists public.content_media (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.content_articles(id) on delete cascade,
  storage_key text not null,
  media_type text not null default 'image',
  alt_text text,
  caption text,
  attribution text,
  license_status text not null default 'unverified' check (license_status in ('unverified', 'licensed', 'owned', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.content_automation_settings (
  id text primary key default 'default',
  weekly_target integer not null default 5 check (weekly_target between 0 and 50),
  approval_required boolean not null default true,
  preferred_categories text[] not null default '{}',
  target_destinations text[] not null default '{}',
  preferred_word_count integer not null default 1200 check (preferred_word_count between 300 and 5000),
  schedule_configuration jsonb not null default '{}'::jsonb,
  generation_enabled boolean not null default false,
  cost_limit numeric not null default 0,
  default_language text not null default 'en',
  brand_voice text,
  approved_source_domains text[] not null default '{}',
  image_license text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.content_topics enable row level security;
alter table public.content_generation_jobs enable row level security;
alter table public.content_articles enable row level security;
alter table public.content_article_revisions enable row level security;
alter table public.content_research_sources enable row level security;
alter table public.content_article_links enable row level security;
alter table public.content_reviews enable row level security;
alter table public.content_publication_jobs enable row level security;
alter table public.content_media enable row level security;
alter table public.content_automation_settings enable row level security;

create or replace function public.content_admin_read()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select auth.uid() is not null and public.is_full_admin();
$$;

revoke execute on function public.content_admin_read() from anon;

do $$
declare
  t text;
begin
  foreach t in array array[
    'content_topics', 'content_generation_jobs', 'content_articles',
    'content_article_revisions', 'content_research_sources',
    'content_article_links', 'content_reviews', 'content_publication_jobs',
    'content_media', 'content_automation_settings'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', 'Admins manage ' || t, t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.content_admin_read()) with check (public.content_admin_read())',
      'Admins manage ' || t, t
    );
    execute format('drop policy if exists %I on public.%I', 'Service role manages ' || t, t);
    execute format(
      'create policy %I on public.%I for all to service_role using (true) with check (true)',
      'Service role manages ' || t, t
    );
  end loop;
end;
$$;

insert into public.content_automation_settings (id, default_language, brand_voice, approved_source_domains, image_license)
values (
  'default',
  'en',
  'Warm, precise, locally informed; no unverified claims.',
  '{}',
  'Unverified — do not publish without review.'
)
on conflict (id) do nothing;

comment on table public.content_articles is 'AI-assisted drafts; automation may never set approved_by or publish without a human reviewer.';
comment on table public.content_reviews is 'Immutable human review history for ADR-004 compliance.';
