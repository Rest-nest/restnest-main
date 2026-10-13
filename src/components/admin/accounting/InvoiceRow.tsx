import { useState } from 'react';
import { FileText, CloudOff, Loader2, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import type { InvoiceItem, InvoiceStatus } from './types';
import { fmtDate, fmtMoney, invoiceFileKind } from './invoiceDisplay';

export function StatusBadge({ status, onClick }: { status: InvoiceStatus; onClick: () => void }) {
  const isDone = status === 'done';
  return (
    <button
      onClick={onClick}
      title="Toggle status"
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors border ${
        isDone
          ? 'bg-gray-50 text-gray-500 border-gray-200/60 hover:bg-gray-100'
          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50 shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${isDone ? 'bg-gray-300' : 'bg-gold'}`} />
      {isDone ? 'Done' : 'To do'}
    </button>
  );
}

function OwnerTag({ label, house }: { label: string; house?: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-gray-50 text-gray-600 border border-gray-200/60">
      Owner · {label}
      {house ? <span className="text-gray-400">— {house}</span> : null}
    </span>
  );
}

function BusinessTag() {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-gray-50 text-gray-600 border border-gray-200/60">
      Business
    </span>
  );
}

interface InvoiceRowProps {
  inv: InvoiceItem;
  /** Rendered inside a group card: no own card border/shadow. */
  nested?: boolean;
  driveConnected: boolean;
  syncing: boolean;
  onView: () => void;
  onSyncToDrive: () => void;
  onToggleStatus: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function InvoiceRow({
  inv, nested = false, driveConnected, syncing, onView, onSyncToDrive, onToggleStatus, onEdit, onDelete,
}: InvoiceRowProps) {
  const fileKind = invoiceFileKind(inv);
  const [thumbFailed, setThumbFailed] = useState(false);
  const container = nested
    ? 'group px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-4'
    : 'group bg-white border border-gray-200/60 rounded-2xl p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center gap-4 shadow-[0_1px_3px_rgba(0,0,0,0.01)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)] transition-all duration-300';

  return (
    <div className={container}>
      <div className="flex items-start sm:items-center gap-4 flex-1 w-full">
        <button
          onClick={onView}
          className="shrink-0 w-10 h-10 bg-gray-50 border border-gray-100 rounded-xl flex items-center justify-center relative overflow-hidden group/thumb cursor-pointer hover:border-gray-300 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-200"
        >
          {fileKind === 'image' && inv.fileUrl && !thumbFailed ? (
            <>
              <img
                src={inv.fileUrl}
                alt=""
                onError={() => setThumbFailed(true)}
                className="absolute inset-0 w-full h-full object-cover blur-[1.5px] opacity-70 scale-110"
              />
              <div className="absolute inset-0 bg-black/5 opacity-0 group-hover/thumb:opacity-100 transition-opacity" />
              <FileText className="h-4 w-4 text-gray-800 relative z-10 drop-shadow-sm" />
            </>
          ) : fileKind === 'pdf' ? (
            <span className="text-[9px] font-bold tracking-wide text-red-600 bg-red-50 border border-red-100 rounded px-1 py-0.5">
              PDF
            </span>
          ) : (
            <FileText className="h-4 w-4 text-gray-400 group-hover/thumb:text-gray-600 transition-colors" />
          )}
        </button>

        <div className="flex-1 min-w-0 cursor-pointer" onClick={onView}>
          <div className="font-semibold text-gray-900 text-sm truncate">
            {inv.vendor}
            {inv.description ? <span className="text-gray-500 font-normal"> — {inv.description}</span> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            {inv.type === 'owner' && inv.ownerName ? (
              <OwnerTag label={inv.ownerName} house={inv.houseName} />
            ) : (
              <BusinessTag />
            )}
            <span className="text-xs text-gray-400">
              {fmtDate(inv.date)} · by {inv.createdBy}
              {inv.note ? ` · ${inv.note}` : ''}
            </span>
          </div>

          {(inv.fileName || inv.googleDriveFileId) && (
            <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-xs text-gray-500">
              {inv.fileName && (
                <a
                  href={inv.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-gold transition-colors font-medium underline"
                >
                  <FileText className="h-3.5 w-3.5 text-gray-400" />
                  {inv.fileName}
                </a>
              )}
              {inv.googleDriveLink && (
                <a
                  href={inv.googleDriveLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-600 hover:text-emerald-700 font-medium underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  View on Drive
                </a>
              )}
              {!inv.googleDriveFileId && driveConnected && (
                <button
                  onClick={onSyncToDrive}
                  disabled={syncing}
                  className="inline-flex items-center gap-1 text-gray-400 hover:text-gold transition-colors font-medium"
                >
                  {syncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <CloudOff className="h-3 w-3" />}
                  {syncing ? 'Syncing...' : 'Sync to Drive'}
                </button>
              )}
              {inv.lastSyncedToDrive && (
                <span className="text-[10px] text-gray-400">
                  Synced {fmtDate(inv.lastSyncedToDrive)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-4 shrink-0 border-t sm:border-0 border-gray-100 pt-3 sm:pt-0 mt-1 sm:mt-0">
        <div className="shrink-0 text-base font-semibold text-gray-900">
          {fmtMoney(inv.amount)}
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          <StatusBadge status={inv.status} onClick={onToggleStatus} />

          <div className="shrink-0 flex items-center gap-1">
            <button
              onClick={onEdit}
              aria-label={`Edit invoice from ${inv.vendor}`}
              title="Edit invoice / replace file"
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={onDelete}
              className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
