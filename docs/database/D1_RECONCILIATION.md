# D1 booking and accounting reconciliation

**Status:** Verified on staging only; production untouched  
**Date:** 2026-12-02  
**Database:** `restnest-staging` (`1c8786a0-bcd7-49f2-8b94-71f07c21324f`)  
**Worker version verified:** `672db17a-33bb-4b52-b724-5430867342c2`

## Why this exists

PostgreSQL kept owner invoices and the owner ledger in step with the
`sync_ledger_expense_from_invoice` trigger. D1 has no triggers, so the Worker now
performs that sync in application code. This document records the reconciliation
checks and the live verification of the replacement.

## Reconciliation results (staging snapshot)

Authenticated `GET /admin/reconcile` returned:

| Metric | Value |
|---|---|
| Properties | 42 |
| Experiences | 75 |
| Blog posts | 39 |
| Bookings | 1 |
| Guests | 123 |
| Users | 5 (after temporary verification user cleanup) |
| Booking total price | 2 |
| Owner invoice amount | 8,912.35 |
| Owner invoice count | 19 |
| Accounting expense amount | 8,912.35 |
| Accounting expense count | 19 |
| Accounting payout amount | 0 |
| Accounting payout count | 0 |
| Media objects | 0 |

Invoice breakdown:

| Type | Status | Count | Amount |
|---|---|---|---|
| business | done | 19 | 14,571.84 |
| business | todo | 2 | 1,680.00 |
| owner | done | 18 | 8,716.35 |
| owner | todo | 1 | 196.00 |

Ledger checks:

| Check | Result |
|---|---|
| Owner invoices without a ledger expense | 0 |
| Ledger expenses without an invoice | 0 |
| Invoice/expense field mismatches (`amount`, `owner_id`, `house_id`, `date`) | 0 |
| Absolute amount drift | 0.00 |

Referential checks:

| Check | Result |
|---|---|
| Bookings with a missing guest | 0 |
| Bookings with a missing property | 0 |
| Invoices with a missing owner | 0 |
| Expenses with a missing owner | 0 |

## Ledger sync replacement

`worker/src/ledger.mjs` mirrors the PostgreSQL trigger:

- owner invoice with an `owner_id` → upsert one `accounting_expenses` row by `invoice_id`
- business invoice or removed owner → delete the linked ledger row
- description is `vendor — description`, matching `concat_ws(' — ', ...)`

`POST`, `PATCH` and `DELETE /admin/accounting/invoices/:id` call the sync after
each write. Deletion removes the ledger row and the invoice in one D1 batch.

## Live staging verification

A temporary admin user and invoice were created in staging D1, exercised over
HTTPS, and then removed.

| Step | Observed result |
|---|---|
| Create owner invoice, amount 21.50 | One ledger expense created, amount 21.50, description `Temp Verify 2 — final version check` |
| Update amount to 77.25 | Same ledger row updated, still one row, amount 77.25 |
| Delete invoice | Invoice rows 0, ledger rows 0 |
| Reconcile after delete | Ledger drift 0, referential violations 0 |
| Cleanup | Users 5, credentials 0, temp roles 0, properties 42, invoices 40, expenses 19 |

An earlier pass on Worker version `75904923-69f0-455e-860b-debc3ad78608` also
verified the `business`-type switch deleting the ledger row. The final refactor
was re-verified on `672db17a-33bb-4b52-b724-5430867342c2` with the steps above.

Unauthenticated requests to `/admin/bookings`, `/admin/accounting/invoices` and
`/admin/reconcile` return `401`, verified against the deployed Worker.

## New endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/bookings` | Bookings with nested guest and property, filters and pagination |
| GET | `/admin/accounting/invoices` | Invoice list with `type`, `status`, `owner_id`, `house_id`, `group_id` filters |
| POST | `/admin/accounting/invoices` | Create invoice and sync the owner ledger |
| PATCH | `/admin/accounting/invoices/:id` | Update invoice and re-sync the owner ledger |
| DELETE | `/admin/accounting/invoices/:id` | Delete invoice and its ledger row atomically |
| GET | `/admin/reconcile` | Counts, booking status totals, invoice breakdown, ledger drift and referential checks |

## Tests

- `worker/scripts/accounting-ledger.test.mjs`: 4 tests covering description
  formatting, insert, update/upsert and deletion. Run with
  `node --experimental-sqlite --test scripts/*.test.mjs`.
- Worker suite total: 12 tests passing.
- TypeScript typecheck and Wrangler bundle dry-run pass.

## Still open

- Admin UI hooks still use Supabase directly; the new endpoints are not wired in yet.
- Booking writes and Hostaway-authoritative availability are not reconciled.
- Realtime replacement latency is not measured.
- Storage byte migration and checksum comparison are not run.
- Production cutover remains separately approval-gated.
