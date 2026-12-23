-- supabase-guest-points-migration-check.sql
--
-- READ ONLY. Five statements, each answering one question about
-- supabase/migrations/20261220010000_manual_guest_points.sql, added by commit
-- a39198d ("feat: let admins award guest reward points with an audited reason",
-- Waseem <waseem@softylus.com>, 2026-12-20 10:28:55 +0300) in RestNestHQ/restnest.
--
-- Nothing here writes. No insert, no update, no alter, no create, and the
-- function under inspection is never called: statements 2 and 5 read the
-- catalogues, statement 4 counts rows. Paste it into the Supabase SQL editor
-- against the production project that restnest-prod-api's SUPABASE_URL points at.
--
-- Why this exists (#158): the migration is not in production's checkout, the live
-- admin predates it, and nobody has confirmed whether the database was migrated
-- ahead of the dashboard. Its own header says "Apply before deploying the
-- dashboard", so the order matters and the answer has to come from the database.

-- Statement 1 — the three objects the migration touches. Expected if applied:
-- awarded_by PRESENT and the function PRESENT. If both read ABSENT the migration
-- has never run here and the feature cannot work.
select 'guest_reward_entries table' as probe,
       case when to_regclass('public.guest_reward_entries') is null
            then 'ABSENT' else 'PRESENT' end as verdict
union all
select 'guest_reward_entries.awarded_by column',
       case when exists (select 1
                           from information_schema.columns
                          where table_schema = 'public'
                            and table_name   = 'guest_reward_entries'
                            and column_name  = 'awarded_by')
            then 'PRESENT' else 'ABSENT' end
union all
select 'function add_guest_reward_points, any signature',
       case when exists (select 1
                           from pg_proc p
                           join pg_namespace n on n.oid = p.pronamespace
                          where n.nspname = 'public'
                            and p.proname = 'add_guest_reward_points')
            then 'PRESENT' else 'ABSENT' end
union all
select 'guest_reward_wallets table',
       case when to_regclass('public.guest_reward_wallets') is null
            then 'ABSENT' else 'PRESENT' end
union all
select 'checked at', now()::text;

-- Statement 2 — what the function actually is. Expected if applied: signature
-- (target_account uuid, amount integer, reason text, request_id uuid),
-- security_definer yes, search_path_config "search_path=", and an acl that
-- grants execute to authenticated only. An empty result set here while statement 1
-- says PRESENT would mean a different signature than the migration defines.
select p.proname                                             as probe,
       pg_get_function_identity_arguments(p.oid)             as signature,
       case when p.prosec then 'yes' else 'no' end           as security_definer,
       coalesce(array_to_string(p.proconfig, ' '), '(none)') as search_path_config,
       coalesce(p.proacl::text, '(default)')                 as acl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'add_guest_reward_points';

-- Statement 3 — the migration ledger. A row for version 20261220010000 means the
-- file went through the migration runner; no row while statement 1 says PRESENT
-- means it was applied by hand and the ledger will never show it. If the editor
-- reports that supabase_migrations.schema_migrations does not exist, that is also
-- an answer: this project has never been migrated through the CLI, so the ledger
-- proves nothing either way and statements 1, 2 and 4 carry the verdict.
select version, name
from supabase_migrations.schema_migrations
where version = '20261220010000'
   or name like '%guest_points%';

-- Statement 3b — context for the above: the five most recent ledger rows. If this
-- returns nothing at all, the ledger is unused and statement 3's silence is not
-- evidence of anything.
select version, name
from supabase_migrations.schema_migrations
order by version desc
limit 5;

-- Statement 4 — whether the new column has ever been used. A count above zero
-- means the migration ran and an admin has already awarded points. An editor
-- error naming awarded_by is the answer too: the column does not exist, so the
-- migration is not applied.
select count(*) as rows_with_awarded_by
from public.guest_reward_entries
where awarded_by is not null;

-- Statement 5 — the constraint the migration's idempotency depends on.
-- `on conflict (source_key) do nothing` needs a unique index on source_key; if
-- this returns no unique constraint over source_key, the function would raise on
-- its first duplicate request even though it was created successfully. An error
-- naming guest_reward_entries means that table is absent, which statement 1
-- already reported.
select con.conname                          as constraint_name,
       pg_get_constraintdef(con.oid)        as definition
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'guest_reward_entries'
  and con.contype in ('u', 'p');