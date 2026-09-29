-- Owner invoices now flow into the Owner Ledger automatically.
--
-- Every invoice with type = 'owner' and an owner keeps exactly one matching row in
-- accounting_expenses (linked by invoice_id). A trigger keeps that row in sync when the
-- invoice is created, edited (amount, date, house, owner, type...) or deleted, so the
-- bookkeeper never has to enter the same expense twice and the two can't drift apart.
--
-- Owner invoices without a house ("General") are stored with house_id = NULL and
-- owner_id set, so they still roll up to the right owner.
--
-- Safe to run more than once. Existing owner invoices are backfilled at the end.
-- Apply manually in Supabase Studio → SQL Editor.

begin;

-- 1) Link columns on expenses -------------------------------------------------------
alter table public.accounting_expenses
  add column if not exists invoice_id uuid references public.accounting_invoices (id) on delete cascade;

alter table public.accounting_expenses
  add column if not exists owner_id uuid references public.accounting_owners (id) on delete cascade;

-- One ledger expense per invoice (NULLs allowed for manually added expenses)
create unique index if not exists accounting_expenses_invoice_id_key
  on public.accounting_expenses (invoice_id);

create index if not exists accounting_expenses_owner_id_idx
  on public.accounting_expenses (owner_id);

-- 2) Sync function -------------------------------------------------------------------
create or replace function public.sync_ledger_expense_from_invoice()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.type = 'owner' and new.owner_id is not null then
    insert into accounting_expenses (invoice_id, owner_id, house_id, house_name, description, date, amount)
    values (
      new.id,
      new.owner_id,
      new.house_id,
      new.house_name,
      concat_ws(' — ', nullif(trim(new.vendor), ''), nullif(trim(new.description), '')),
      new.date,
      new.amount
    )
    on conflict (invoice_id) do update set
      owner_id    = excluded.owner_id,
      house_id    = excluded.house_id,
      house_name  = excluded.house_name,
      description = excluded.description,
      date        = excluded.date,
      amount      = excluded.amount,
      updated_at  = now();
  else
    -- Switched to a business invoice, or the owner was removed
    delete from accounting_expenses where invoice_id = new.id;
  end if;

  return null;
end;
$$;

-- 3) Trigger: only fires when a field that affects the ledger changes
--    (toggling To do / Done or Drive sync does not touch the ledger).
--    Deleting an invoice removes its expense via ON DELETE CASCADE.
drop trigger if exists trg_sync_ledger_expense_from_invoice on public.accounting_invoices;

create trigger trg_sync_ledger_expense_from_invoice
  after insert or update of type, owner_id, house_id, house_name, vendor, description, date, amount
  on public.accounting_invoices
  for each row
  execute function public.sync_ledger_expense_from_invoice();

-- 4) Backfill existing owner invoices ----------------------------------------------------
insert into public.accounting_expenses (invoice_id, owner_id, house_id, house_name, description, date, amount)
select
  i.id,
  i.owner_id,
  i.house_id,
  i.house_name,
  concat_ws(' — ', nullif(trim(i.vendor), ''), nullif(trim(i.description), '')),
  i.date,
  i.amount
from public.accounting_invoices i
where i.type = 'owner'
  and i.owner_id is not null
on conflict (invoice_id) do nothing;

commit;
