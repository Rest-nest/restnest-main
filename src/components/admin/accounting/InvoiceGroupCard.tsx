import { Layers } from 'lucide-react';
import type { InvoiceItem } from './types';
import { fmtDate, fmtMoney } from './invoiceDisplay';

interface InvoiceGroupCardProps {
  invoices: InvoiceItem[];
  /** Renders one invoice of the group (uses the same row as ungrouped invoices). */
  renderInvoice: (inv: InvoiceItem) => React.ReactNode;
}

/**
 * Invoices uploaded together (e.g. two vendor invoices paid in one payment),
 * shown as one entry: a summary header with the combined total, then each invoice
 * with its own file, status and actions.
 */
export function InvoiceGroupCard({ invoices, renderInvoice }: InvoiceGroupCardProps) {
  const total = invoices.reduce((sum, inv) => sum + inv.amount, 0);
  const doneCount = invoices.filter((inv) => inv.status === 'done').length;
  const vendors = [...new Set(invoices.map((inv) => inv.vendor.trim()).filter(Boolean))];
  const dates = invoices.map((inv) => inv.date).filter(Boolean).sort();
  const dateLabel =
    dates.length === 0 ? '' : dates[0] === dates[dates.length - 1]
      ? fmtDate(dates[0])
      : `${fmtDate(dates[0])} – ${fmtDate(dates[dates.length - 1])}`;

  return (
    <div className="bg-white border border-gray-200/60 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.01)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)] transition-all duration-300">
      <div className="px-4 sm:px-5 py-3 bg-gray-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="shrink-0 w-8 h-8 rounded-lg bg-white border border-gray-200/70 flex items-center justify-center">
            <Layers className="h-4 w-4 text-gold" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-gray-900 truncate">
              {vendors.join(', ') || 'Invoices'}
              <span className="text-gray-500 font-normal"> — {invoices.length} invoices paid together</span>
            </div>
            <div className="text-xs text-gray-400 mt-0.5">
              {dateLabel}
              {dateLabel ? ' · ' : ''}
              {doneCount === invoices.length ? 'All done' : `${doneCount} of ${invoices.length} done`}
            </div>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[11px] font-medium text-gray-400 uppercase tracking-wide">Total</div>
          <div className="text-base font-semibold text-gray-900">{fmtMoney(total)}</div>
        </div>
      </div>
      <div className="divide-y divide-gray-100">
        {invoices.map((inv) => (
          <div key={inv.id}>{renderInvoice(inv)}</div>
        ))}
      </div>
    </div>
  );
}
