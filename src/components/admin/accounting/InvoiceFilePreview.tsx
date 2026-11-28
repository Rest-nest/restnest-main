import { useEffect, useState } from 'react';
import { FileText, ExternalLink } from 'lucide-react';
import type { InvoiceItem } from './types';
import { invoiceFileKind } from './invoiceDisplay';

function OpenFileButton({ url, label }: { url: string; label: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-medium text-gray-700 hover:bg-gray-50 hover:text-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors"
    >
      <ExternalLink className="h-3.5 w-3.5 text-gray-400" />
      {label}
    </a>
  );
}

function FileFallback({ inv, message }: { inv: InvoiceItem; message: string }) {
  return (
    <div className="text-center px-4">
      <FileText className="h-14 w-14 text-[#597063] mx-auto mb-3 stroke-[2]" />
      <div className="text-[13px] text-gray-500 font-medium mb-3 break-all">{inv.fileName || message}</div>
      {inv.fileUrl && <OpenFileButton url={inv.fileUrl} label="Open file" />}
    </div>
  );
}

/**
 * Preview of an invoice's file in the details dialog: images inline, PDFs in the
 * browser's own PDF viewer, anything else as a file card with an "Open" button.
 */
export function InvoiceFilePreview({ inv }: { inv: InvoiceItem }) {
  const kind = invoiceFileKind(inv);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [inv.id, inv.fileUrl]);

  const frame = 'w-full bg-gray-50/80 rounded-xl border border-gray-200/60 overflow-hidden relative shadow-inner';

  if (kind === 'pdf' && inv.fileUrl) {
    return (
      <div className="space-y-2">
        <div className={`${frame} h-[360px] sm:h-[420px]`}>
          <iframe
            src={`${inv.fileUrl}#view=FitH`}
            title={inv.fileName || 'Invoice PDF'}
            className="w-full h-full bg-white"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] text-gray-400 truncate">{inv.fileName}</span>
          <OpenFileButton url={inv.fileUrl} label="Open PDF" />
        </div>
      </div>
    );
  }

  return (
    <div className={`${frame} h-[280px] sm:h-[320px] flex items-center justify-center`}>
      {kind === 'image' && inv.fileUrl && !imageFailed ? (
        <a
          href={inv.fileUrl}
          target="_blank"
          rel="noreferrer"
          className="block w-full h-full p-4 cursor-zoom-in hover:opacity-95 transition-opacity flex items-center justify-center"
          title="Click to view full size"
        >
          <img
            src={inv.fileUrl}
            onError={() => setImageFailed(true)}
            className="max-w-full max-h-full object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.08)] rounded-md"
            alt="Receipt preview"
          />
        </a>
      ) : kind === 'none' ? (
        <div className="text-center px-4">
          <FileText className="h-14 w-14 text-[#597063] mx-auto mb-3 stroke-[2]" />
          <span className="text-[13px] text-gray-400 font-medium">No file uploaded for this invoice</span>
        </div>
      ) : (
        <FileFallback inv={inv} message="Preview not available for this file type" />
      )}
    </div>
  );
}
