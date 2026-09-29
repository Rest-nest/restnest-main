import { format, parseISO } from 'date-fns';
import type { InvoiceItem } from './types';

export function fmtDate(iso: string): string {
  try { return format(parseISO(iso), 'MMM d'); } catch { return iso; }
}

export function fmtMoney(n: number): string {
  return '$' + n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export type InvoiceFileKind = 'image' | 'pdf' | 'other' | 'none';

// Formats every browser can show in an <img>; HEIC/TIFF are left as "other"
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'svg']);

function extensionOf(value?: string): string {
  if (!value) return '';
  const path = value.split(/[?#]/)[0];
  const dot = path.lastIndexOf('.');
  return dot === -1 ? '' : path.slice(dot + 1).toLowerCase();
}

/** How an invoice's file can be previewed, from its file name (or URL when there's no name). */
export function invoiceFileKind(inv: Pick<InvoiceItem, 'fileUrl' | 'fileName'>): InvoiceFileKind {
  if (!inv.fileUrl) return 'none';
  const ext = extensionOf(inv.fileName) || extensionOf(inv.fileUrl);
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  return 'other';
}

export type InvoiceListItem =
  | { kind: 'single'; invoice: InvoiceItem }
  | { kind: 'group'; groupId: string; invoices: InvoiceItem[] };

/**
 * Turns the (filtered) invoice list into list items: invoices that were uploaded
 * together become one group, placed where the first of them appears. A group with
 * only one visible invoice (e.g. after filtering) is shown as a normal row.
 */
export function groupInvoices(invoices: InvoiceItem[]): InvoiceListItem[] {
  const byGroup = new Map<string, InvoiceItem[]>();
  for (const inv of invoices) {
    if (!inv.groupId) continue;
    const list = byGroup.get(inv.groupId);
    if (list) list.push(inv);
    else byGroup.set(inv.groupId, [inv]);
  }

  const items: InvoiceListItem[] = [];
  const placed = new Set<string>();
  for (const inv of invoices) {
    const members = inv.groupId ? byGroup.get(inv.groupId) : undefined;
    if (!inv.groupId || !members || members.length < 2) {
      items.push({ kind: 'single', invoice: inv });
      continue;
    }
    if (placed.has(inv.groupId)) continue;
    placed.add(inv.groupId);
    // Show members in the order they were entered (oldest first)
    items.push({ kind: 'group', groupId: inv.groupId, invoices: [...members].reverse() });
  }
  return items;
}
