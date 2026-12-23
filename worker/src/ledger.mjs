// Owner-ledger sync for D1.
//
// PostgreSQL kept `accounting_expenses` in step with owner invoices through the
// `sync_ledger_expense_from_invoice` trigger. D1 has no triggers, so invoice
// writes call these statements instead.

export function ledgerDescription(vendor, description) {
  return [vendor, description]
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean)
    .join(' — ')
}

/**
 * @param {Record<string, unknown>} invoice
 * @param {{ id?: string, now?: string }} [options]
 * @returns {Array<{ sql: string, params: unknown[] }>}
 */
export function ledgerSyncStatements(invoice, options = {}) {
  if (invoice && invoice.type === 'owner' && invoice.owner_id) {
    const now = options.now ?? new Date().toISOString()
    const id = options.id ?? crypto.randomUUID()
    return [{
      sql: `INSERT INTO accounting_expenses
              (id, created_at, updated_at, invoice_id, owner_id, house_id, house_name, description, date, amount)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(invoice_id) DO UPDATE SET
              owner_id = excluded.owner_id,
              house_id = excluded.house_id,
              house_name = excluded.house_name,
              description = excluded.description,
              date = excluded.date,
              amount = excluded.amount,
              updated_at = excluded.updated_at`,
      params: [
        id,
        now,
        now,
        invoice.id,
        invoice.owner_id,
        invoice.house_id ?? null,
        invoice.house_name ?? null,
        ledgerDescription(invoice.vendor, invoice.description),
        invoice.date,
        invoice.amount,
      ],
    }]
  }

  // Switched to a business invoice, or the owner was removed.
  return [{
    sql: 'DELETE FROM accounting_expenses WHERE invoice_id = ?',
    params: [invoice?.id],
  }]
}
