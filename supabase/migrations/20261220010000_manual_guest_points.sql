-- Apply before deploying the dashboard. The guest API selects public fields only.
alter table public.guest_reward_entries add column awarded_by uuid;

create function public.add_guest_reward_points(
  target_account uuid, amount integer, reason text, request_id uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  entry_id uuid;
  request_key text := 'manual:' || request_id::text;
  note text := regexp_replace(reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
  if not exists (select 1 from public.admin_user_roles
                 where user_id = actor and role in ('admin', 'super_admin')) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if request_id is null or amount is null or amount not between 1 and 1000000
     or note is null or length(note) not between 1 and 200 then
    raise exception 'Invalid points or reason' using errcode = '22023';
  end if;

  perform 1 from public.guest_reward_wallets where account_id = target_account for update;
  if not found then raise exception 'Wallet unavailable' using errcode = 'P0002'; end if;

  insert into public.guest_reward_entries(account_id, source_key, points, kind, description, awarded_by)
  values (target_account, request_key, amount, 'adjustment', note, actor)
  on conflict (source_key) do nothing returning id into entry_id;
  if entry_id is null then
    select id into entry_id from public.guest_reward_entries
    where source_key = request_key and account_id = target_account
      and awarded_by = actor and points = amount and description = note and kind = 'adjustment';
    if not found then raise exception 'Request already used' using errcode = '23505'; end if;
    return entry_id;
  end if;

  update public.guest_reward_wallets set balance = balance + amount where account_id = target_account;
  return entry_id;
end;
$$;

revoke all on function public.add_guest_reward_points(uuid, integer, text, uuid) from public, anon, service_role;
grant execute on function public.add_guest_reward_points(uuid, integer, text, uuid) to authenticated;
