-- Additive accounting field. Existing invoices retain NULL; no rows are rewritten.
alter table public.accounting_invoices
  add column if not exists payment_method text;

comment on column public.accounting_invoices.payment_method is
  'Free-text answer to How was it paid? on an uploaded invoice.';
