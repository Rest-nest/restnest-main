grant select on public.guest_accounts, public.guest_account_bookings, public.guest_reward_wallets,
  public.guest_reward_entries, public.guest_reward_redemptions to authenticated;

create policy "admins read guest accounts" on public.guest_accounts for select to authenticated
  using (exists(select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy "admins read guest booking links" on public.guest_account_bookings for select to authenticated
  using (exists(select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy "admins read reward wallets" on public.guest_reward_wallets for select to authenticated
  using (exists(select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy "admins read reward entries" on public.guest_reward_entries for select to authenticated
  using (exists(select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));
create policy "admins read reward redemptions" on public.guest_reward_redemptions for select to authenticated
  using (exists(select 1 from public.admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')));

create or replace function public.resolve_guest_reward_redemption(
  redemption_id uuid,
  resolution text,
  note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare redemption public.guest_reward_redemptions%rowtype;
begin
  if not exists(select 1 from admin_user_roles where user_id = auth.uid() and role in ('admin','super_admin')) then
    raise exception 'Not authorized';
  end if;
  if resolution not in ('applied','cancelled') then raise exception 'Invalid resolution'; end if;
  select * into redemption from guest_reward_redemptions where id = redemption_id for update;
  if not found then raise exception 'Redemption not found'; end if;
  if redemption.status <> 'requested' then return; end if;
  perform 1 from guest_reward_wallets where account_id = redemption.account_id for update;
  if resolution = 'cancelled' then
    update guest_reward_wallets set balance = balance + redemption.points, reserved = reserved - redemption.points
      where account_id = redemption.account_id;
  else
    update guest_reward_wallets set reserved = reserved - redemption.points where account_id = redemption.account_id;
    insert into guest_reward_entries(account_id, source_key, points, kind, description, reservation_id)
      values(redemption.account_id, 'redemption:' || redemption.id::text, -redemption.points, 'redeem',
        coalesce(nullif(trim(note), ''), 'Accommodation points credit'), redemption.reservation_id)
      on conflict (source_key) do nothing;
  end if;
  update guest_reward_redemptions set status = resolution, resolved_at = now(), resolved_by = auth.uid(), resolution_note = note
    where id = redemption_id;
end;
$$;

revoke all on function public.resolve_guest_reward_redemption(uuid, text, text) from public, anon;
grant execute on function public.resolve_guest_reward_redemption(uuid, text, text) to authenticated, service_role;
