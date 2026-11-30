-- Run AFTER loading the candidate migration inside BEGIN, then always ROLLBACK.
-- Only randomly named fixture accounts are touched.
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); n bigint; c bigint;
begin
  insert into guest_accounts(id,email) values(a,a::text || '@example.invalid'),(b,b::text || '@example.invalid');
  insert into guest_reward_wallets(account_id) values(a),(b);
  n := reconcile_guest_stay_reward(a,'isolated-booking',280,14000,'Completed stay');
  if n <> 280 then raise exception 'Initial award failed'; end if;
  n := reconcile_guest_stay_reward(a,'isolated-booking',280,14000,'Retry');
  select count(*) into c from guest_reward_entries where account_id=a;
  if n <> 280 or c <> 1 then raise exception 'Retry duplicated award'; end if;
  n := reconcile_guest_stay_reward(a,'isolated-booking',0,14000,'Cancelled');
  if n <> 0 then raise exception 'Reversal failed'; end if;
  n := reconcile_guest_stay_reward(a,'isolated-booking',280,14000,'Eligible again');
  if n <> 280 then raise exception 'Re-award failed'; end if;
  n := reconcile_guest_stay_reward(a,'isolated-booking',0,14000,'Cancelled again');
  n := reconcile_guest_stay_reward(a,'isolated-booking',280,14000,'Eligible again');
  if n <> 280 then raise exception 'Repeated cycle failed'; end if;
  n := reconcile_guest_stay_reward(b,'isolated-booking',280,14000,'Other account');
  if n <> 280 then raise exception 'Account isolation failed'; end if;
  insert into guest_reward_entries(account_id,source_key,points,kind,description,reservation_id)
    values(a,'redemption:' || a::text,-100,'redeem','Applied credit','isolated-booking');
  update guest_reward_wallets set balance=balance-100 where account_id=a;
  n := reconcile_guest_stay_reward(a,'isolated-booking',280,14000,'Retry after redemption');
  if n <> 180 then raise exception 'Redeemed points were incorrectly re-awarded'; end if;
  -- Insufficient balance must be visible as an error, never silently discarded.
  begin
    perform reconcile_guest_stay_reward(a,'isolated-booking',0,14000,'Reversal after spending');
    raise exception 'Expected insufficient balance error';
  exception when raise_exception then
    if sqlerrm <> 'Reward reversal exceeds available balance' then raise; end if;
  end;
  raise notice 'PASS: award, retry, reversal, repeated re-award, isolation, redemption and insufficient balance';
end;
$$;
