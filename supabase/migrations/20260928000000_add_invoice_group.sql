-- Invoices paid together (e.g. two vendor invoices settled in one payment) are
-- uploaded in one go and share a group_id, so the admin can show them as one
-- grouped entry. Each invoice keeps its own file, amount, owner and status.
--
-- Nullable: single invoices (and every invoice created before this) have no group.
-- Safe to run more than once. Apply manually in Supabase Studio → SQL Editor.

alter table public.accounting_invoices
  add column if not exists group_id uuid;

create index if not exists accounting_invoices_group_id_idx
  on public.accounting_invoices (group_id)
  where group_id is not null;
