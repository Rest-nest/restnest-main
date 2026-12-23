-- Analytics hardening: retry deduplication and retention helpers.
-- These functions are inert until called by an operator or a scheduled job.

alter table public.analytics_events
  add column if not exists deduplication_key text;

create unique index if not exists idx_analytics_events_deduplication_key
  on public.analytics_events (deduplication_key)
  where deduplication_key is not null;

create or replace function public.purge_analytics_events(p_retention_days integer default 365)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
  v_days integer := greatest(1, least(p_retention_days, 3650));
begin
  delete from public.analytics_events
  where occurred_at < now() - make_interval(days => v_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

create or replace function public.purge_analytics_consent(p_retention_days integer default 730)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
  v_days integer := greatest(1, least(p_retention_days, 3650));
begin
  delete from public.analytics_consent
  where updated_at < now() - make_interval(days => v_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.purge_analytics_events(integer) from public, anon;
revoke all on function public.purge_analytics_consent(integer) from public, anon;
grant execute on function public.purge_analytics_events(integer) to service_role;
grant execute on function public.purge_analytics_consent(integer) to service_role;

comment on column public.analytics_events.deduplication_key is 'Stable hash used to ignore retried client events.';
comment on function public.purge_analytics_events(integer) is 'Deletes raw first-party events older than the supplied retention window. Aggregates are retained.';
comment on function public.purge_analytics_consent(integer) is 'Deletes stale consent records older than the supplied retention window.';
