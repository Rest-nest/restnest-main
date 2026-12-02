-- First-party analytics foundation.
-- ADR-003: first-party events are the internal source of truth. Third-party
-- metrics are stored in separately labelled dimensions and never merged into
-- these totals. No plaintext credentials or personal identifiers are stored.

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  event_name text not null check (char_length(event_name) between 1 and 80),
  event_version integer not null default 1,
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  visitor_id text,
  session_id text,
  page_path text,
  referrer text,
  source text,
  medium text,
  campaign text,
  property_id uuid,
  article_id uuid,
  event_properties jsonb not null default '{}'::jsonb,
  consent_state jsonb not null default '{}'::jsonb
);

create index if not exists idx_analytics_events_occurred_at on public.analytics_events (occurred_at desc);
create index if not exists idx_analytics_events_name on public.analytics_events (event_name, occurred_at desc);
create index if not exists idx_analytics_events_page on public.analytics_events (page_path, occurred_at desc);
create index if not exists idx_analytics_events_visitor on public.analytics_events (visitor_id, occurred_at desc);
create index if not exists idx_analytics_events_property on public.analytics_events (property_id) where property_id is not null;
create index if not exists idx_analytics_events_article on public.analytics_events (article_id) where article_id is not null;

create table if not exists public.analytics_daily_aggregates (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  dimension_type text not null check (dimension_type in ('event', 'page', 'source', 'integration')),
  dimension_key text not null,
  metric_name text not null,
  metric_value numeric not null default 0,
  aggregation_version integer not null default 1,
  calculated_at timestamptz not null default now(),
  unique (date, dimension_type, dimension_key, metric_name, aggregation_version)
);

create index if not exists idx_analytics_daily_aggregates_date on public.analytics_daily_aggregates (date desc);
create index if not exists idx_analytics_daily_aggregates_dimension on public.analytics_daily_aggregates (dimension_type, dimension_key, date desc);

create table if not exists public.analytics_integrations (
  id uuid primary key default gen_random_uuid(),
  provider text not null unique check (provider in ('first_party', 'ga4', 'gsc', 'meta')),
  account_identifier text,
  property_identifier text,
  status text not null default 'not_configured' check (status in ('not_configured', 'configured', 'syncing', 'healthy', 'error')),
  last_sync_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.analytics_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('ga4', 'gsc', 'meta')),
  sync_type text not null default 'daily_metrics',
  start_date date,
  end_date date,
  status text not null default 'running' check (status in ('running', 'success', 'partial', 'failed')),
  attempts integer not null default 0,
  last_error text,
  details jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_analytics_sync_jobs_provider on public.analytics_sync_jobs (provider, started_at desc);

create table if not exists public.analytics_attribution (
  id uuid primary key default gen_random_uuid(),
  conversion_type text not null,
  conversion_id text not null,
  visitor_id text,
  session_id text,
  source text,
  medium text,
  campaign text,
  attribution_model text not null default 'last_non_direct',
  attributed_value numeric,
  currency text,
  created_at timestamptz not null default now(),
  unique (conversion_type, conversion_id, attribution_model)
);

create table if not exists public.analytics_consent (
  id uuid primary key default gen_random_uuid(),
  consent_identifier text not null unique,
  consent_categories jsonb not null default '{}'::jsonb,
  policy_version text not null default '2026-11-28',
  consented_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.analytics_events enable row level security;
alter table public.analytics_daily_aggregates enable row level security;
alter table public.analytics_integrations enable row level security;
alter table public.analytics_sync_jobs enable row level security;
alter table public.analytics_attribution enable row level security;
alter table public.analytics_consent enable row level security;

drop policy if exists "Service role manages analytics events" on public.analytics_events;
create policy "Service role manages analytics events" on public.analytics_events
  for all to service_role using (true) with check (true);

drop policy if exists "Admins read analytics aggregates" on public.analytics_daily_aggregates;
create policy "Admins read analytics aggregates" on public.analytics_daily_aggregates
  for select to authenticated using (public.is_full_admin());

drop policy if exists "Service role manages analytics aggregates" on public.analytics_daily_aggregates;
create policy "Service role manages analytics aggregates" on public.analytics_daily_aggregates
  for all to service_role using (true) with check (true);

drop policy if exists "Admins read analytics integrations" on public.analytics_integrations;
create policy "Admins read analytics integrations" on public.analytics_integrations
  for select to authenticated using (public.is_full_admin());

drop policy if exists "Service role manages analytics integrations" on public.analytics_integrations;
create policy "Service role manages analytics integrations" on public.analytics_integrations
  for all to service_role using (true) with check (true);

drop policy if exists "Admins read analytics sync jobs" on public.analytics_sync_jobs;
create policy "Admins read analytics sync jobs" on public.analytics_sync_jobs
  for select to authenticated using (public.is_full_admin());

drop policy if exists "Service role manages analytics sync jobs" on public.analytics_sync_jobs;
create policy "Service role manages analytics sync jobs" on public.analytics_sync_jobs
  for all to service_role using (true) with check (true);

drop policy if exists "Admins read analytics attribution" on public.analytics_attribution;
create policy "Admins read analytics attribution" on public.analytics_attribution
  for select to authenticated using (public.is_full_admin());

drop policy if exists "Service role manages analytics attribution" on public.analytics_attribution;
create policy "Service role manages analytics attribution" on public.analytics_attribution
  for all to service_role using (true) with check (true);

drop policy if exists "Service role manages analytics consent" on public.analytics_consent;
create policy "Service role manages analytics consent" on public.analytics_consent
  for all to service_role using (true) with check (true);

-- Immediate lightweight aggregation. The full refresh function below recomputes
-- exact counts including unique visitors and is safe to run on a schedule.
create or replace function public.update_analytics_daily_aggregates_on_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.analytics_daily_aggregates (
    date, dimension_type, dimension_key, metric_name, metric_value, aggregation_version
  ) values (
    date(new.occurred_at), 'event', new.event_name, 'events', 1, 1
  )
  on conflict (date, dimension_type, dimension_key, metric_name, aggregation_version)
  do update set metric_value = public.analytics_daily_aggregates.metric_value + 1,
                calculated_at = now();

  if new.page_path is not null then
    insert into public.analytics_daily_aggregates (
      date, dimension_type, dimension_key, metric_name, metric_value, aggregation_version
    ) values (
      date(new.occurred_at), 'page', new.page_path, 'views', 1, 1
    )
    on conflict (date, dimension_type, dimension_key, metric_name, aggregation_version)
    do update set metric_value = public.analytics_daily_aggregates.metric_value + 1,
                  calculated_at = now();
  end if;

  return new;
end;
$$;

drop trigger if exists analytics_events_daily_aggregate_trigger on public.analytics_events;
create trigger analytics_events_daily_aggregate_trigger
  after insert on public.analytics_events
  for each row execute function public.update_analytics_daily_aggregates_on_insert();

create or replace function public.refresh_analytics_daily_aggregates(p_start date, p_end date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  delete from public.analytics_daily_aggregates
  where date between p_start and p_end
    and dimension_type in ('event', 'page', 'source')
    and aggregation_version = 1;

  insert into public.analytics_daily_aggregates (
    date, dimension_type, dimension_key, metric_name, metric_value, aggregation_version
  )
  select date(occurred_at), 'event', event_name, 'events', count(*), 1
  from public.analytics_events
  where date(occurred_at) between p_start and p_end
  group by 1, 2, 3, 4;

  insert into public.analytics_daily_aggregates (
    date, dimension_type, dimension_key, metric_name, metric_value, aggregation_version
  )
  select date(occurred_at), 'event', event_name, 'unique_visitors', count(distinct visitor_id), 1
  from public.analytics_events
  where date(occurred_at) between p_start and p_end
    and visitor_id is not null
  group by 1, 2, 3, 4;

  insert into public.analytics_daily_aggregates (
    date, dimension_type, dimension_key, metric_name, metric_value, aggregation_version
  )
  select date(occurred_at), 'page', page_path, 'views', count(*), 1
  from public.analytics_events
  where date(occurred_at) between p_start and p_end
    and page_path is not null
  group by 1, 2, 3, 4;

  insert into public.analytics_daily_aggregates (
    date, dimension_type, dimension_key, metric_name, metric_value, aggregation_version
  )
  select date(occurred_at), 'source', coalesce(source, 'direct'), 'events', count(*), 1
  from public.analytics_events
  where date(occurred_at) between p_start and p_end
  group by 1, 2, 3, 4;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke execute on function public.refresh_analytics_daily_aggregates(date, date) from anon;

insert into public.analytics_integrations (provider, status, configuration)
values
  ('first_party', 'configured', '{"source_of_truth": true}'::jsonb),
  ('ga4', 'not_configured', '{}'::jsonb),
  ('gsc', 'not_configured', '{}'::jsonb),
  ('meta', 'not_configured', '{}'::jsonb)
on conflict (provider) do nothing;

comment on table public.analytics_events is 'First-party event raw store. ADR-003 internal source of truth; no PII.';
comment on table public.analytics_daily_aggregates is 'Daily first-party and explicitly labelled third-party metric aggregates.';
