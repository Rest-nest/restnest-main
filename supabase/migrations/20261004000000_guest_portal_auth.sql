-- Guest portal credentials are server-side only. Never grant guest sessions
-- access to the existing authenticated admin tables.
create table if not exists public.guest_login_rate_limits (
  key_hash text primary key,
  attempt_count integer not null default 0,
  window_started_at timestamptz not null default now()
);

create table if not exists public.guest_login_challenges (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  reservation_id text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists guest_login_challenges_created_at_idx
  on public.guest_login_challenges (created_at);

create table if not exists public.guest_login_sessions (
  token_hash text primary key,
  email text not null,
  reservation_id text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists guest_login_sessions_expires_at_idx
  on public.guest_login_sessions (expires_at);

alter table public.guest_login_rate_limits enable row level security;
alter table public.guest_login_challenges enable row level security;
alter table public.guest_login_sessions enable row level security;

revoke all on public.guest_login_rate_limits from anon, authenticated;
revoke all on public.guest_login_challenges from anon, authenticated;
revoke all on public.guest_login_sessions from anon, authenticated;

-- Atomic across server instances; the caller supplies only a hashed identifier.
create or replace function public.allow_guest_login_attempt(
  identifier_hash text, maximum_attempts integer, window_duration interval
) returns boolean language plpgsql security definer set search_path = public as $$
declare current_count integer;
begin
  if length(identifier_hash) != 64 or maximum_attempts < 1 or window_duration <= interval '0 seconds' then
    return false;
  end if;
  insert into public.guest_login_rate_limits (key_hash, attempt_count, window_started_at)
  values (identifier_hash, 1, now())
  on conflict (key_hash) do update set
    attempt_count = case
      when guest_login_rate_limits.window_started_at + window_duration <= now() then 1
      else guest_login_rate_limits.attempt_count + 1
    end,
    window_started_at = case
      when guest_login_rate_limits.window_started_at + window_duration <= now() then now()
      else guest_login_rate_limits.window_started_at
    end
  returning attempt_count into current_count;
  return current_count <= maximum_attempts;
end;
$$;

create or replace function public.consume_guest_login_challenge(
  challenge_id uuid, submitted_hash text
) returns table (verified_email text, verified_reservation_id text)
language plpgsql security definer set search_path = public as $$
declare challenge public.guest_login_challenges%rowtype;
begin
  select * into challenge from public.guest_login_challenges
  where id = challenge_id for update;
  if not found or challenge.consumed_at is not null or challenge.expires_at <= now()
     or challenge.attempts >= 5 then
    return;
  end if;
  update public.guest_login_challenges set attempts = attempts + 1,
    consumed_at = case when code_hash = submitted_hash then now() else null end
  where id = challenge_id;
  if challenge.code_hash = submitted_hash then
    verified_email := challenge.email;
    verified_reservation_id := challenge.reservation_id;
    return next;
  end if;
end;
$$;

revoke all on function public.allow_guest_login_attempt(text, integer, interval) from public, anon, authenticated;
revoke all on function public.consume_guest_login_challenge(uuid, text) from public, anon, authenticated;
grant execute on function public.allow_guest_login_attempt(text, integer, interval) to service_role;
grant execute on function public.consume_guest_login_challenge(uuid, text) to service_role;
