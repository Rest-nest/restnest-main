-- Owner invoices can now be tied to a specific house, since owners may have
-- several houses. Nullable: business invoices and owner-level ("general")
-- invoices have no house.

alter table public.accounting_invoices
  add column if not exists house_id uuid references public.accounting_houses (id) on delete set null;

alter table public.accounting_invoices
  add column if not exists house_name text;
